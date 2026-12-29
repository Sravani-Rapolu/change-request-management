import json

import pytest
from fastapi.testclient import TestClient

import src.api as api
from src.llm import GeneratedRecommendation
from src.predict import Recommendation, SimilarCase


client = TestClient(api.app)


@pytest.fixture(autouse=True)
def disable_live_vector_search(monkeypatch):
    monkeypatch.setattr(api.config, "USE_DATABRICKS_VECTOR_SEARCH", False)


def test_ipcenter_id_only_request_uses_live_ticket_and_source_routing(monkeypatch):
    capture = {}
    _mock_classifier_and_llm_only(monkeypatch, capture)
    monkeypatch.setattr(api, "_databricks_enabled", lambda source: source == "IPCenter")
    record = {
        "incident_number": "123", "ipradar_id": "456", "description": "Host disconnected",
        "log_entry": "Reconnected to vCenter", "assigned_group": "Operations", "company": "Acme",
    }
    monkeypatch.setattr(api.vector_search, "find_incident_record", lambda incident, source: record if (incident, source) == ("456", "IPCenter") else None)
    def capture_recommend(ticket, *_args):
        capture["ticket"] = ticket
        return "Operations", [Recommendation("Operations", 0.8)]
    def capture_retrieval(_ticket, _bundle, **kwargs):
        capture["source"] = kwargs["source"]
        return [SimilarCase("Operations", 0.9, "Host recovered", record, "databricks")]
    monkeypatch.setattr(api, "recommend", capture_recommend)
    monkeypatch.setattr(api, "find_similar_cases", capture_retrieval)
    response = client.post("/incident-management/ipcenter/recommend/generate", json={"ticket": {"IPradar_ID": "456"}})
    assert response.status_code == 200
    assert capture["ticket"]["description"] == "Host disconnected"
    assert capture["source"] == "IPCenter"
    assert response.json()["retrieved_cases"][0]["record"]["log_entry"] == "Reconnected to vCenter"


def test_ipcenter_id_lookup_empty_during_sync_is_not_definitive_absence(monkeypatch):
    monkeypatch.setattr(api, "_get_model_bundle", lambda *_args: {})
    monkeypatch.setattr(api, "_databricks_enabled", lambda source: source == "IPCenter")
    monkeypatch.setattr(api.vector_search, "find_incident_record", lambda *_args: None)
    response = client.post("/incident-management/ipcenter/recommend/generate", json={"ticket": {"IPim_ID": "123"}})
    assert response.status_code == 404
    assert "may not have synced yet" in response.json()["detail"]


def test_ipcenter_id_lookup_failure_is_not_reported_as_missing(monkeypatch):
    monkeypatch.setattr(api, "_get_model_bundle", lambda *_args: {})
    monkeypatch.setattr(api, "_databricks_enabled", lambda source: source == "IPCenter")
    def unavailable(*_args):
        raise RuntimeError("service unavailable")
    monkeypatch.setattr(api.vector_search, "find_incident_record", unavailable)
    response = client.post("/incident-management/ipcenter/recommend/generate", json={"ticket": {"IPim_ID": "123"}})
    assert response.status_code == 502


def test_incident_get_route_accepts_databricks_and_maps_live_ipcenter_ticket(monkeypatch):
    monkeypatch.setattr(api, "_get_model_bundle", lambda *_args: {})
    monkeypatch.setattr(api, "_databricks_enabled", lambda source: source == "IPCenter")
    monkeypatch.setattr(api.vector_search, "incident_number_exists", lambda incident, source: (incident, source) == ("123", "IPCenter"))
    record = {"incident_number": "123", "description": "Host alert", "log_entry": "Host recovered"}
    monkeypatch.setattr(api.vector_search, "find_incident_record", lambda *_args: record)
    captured = {}
    def build(ticket, top_k, mode, case_mode, filters, model_path):
        captured.update(ticket=ticket, mode=mode, model_path=model_path)
        raise api.HTTPException(status_code=418, detail="Reached recommendation builder")
    monkeypatch.setattr(api, "_build_generated_recommendation", build)
    response = client.get("/incident-management/incident/123/recommend?retrieval_mode=databricks")
    assert response.status_code == 418
    assert captured == {"ticket": record, "mode": "databricks", "model_path": api.IPCENTER_MODEL_PATH}


def _mock_chain(monkeypatch, generated: GeneratedRecommendation):
    monkeypatch.setattr(api, "load_model", lambda *_args, **_kwargs: {"dummy": True})
    monkeypatch.setattr(
        api,
        "recommend",
        lambda *_args, **_kwargs: (
            "ADAPTIVE_ServiceDesk",
            [
                Recommendation("ADAPTIVE_ServiceDesk", 0.81),
                Recommendation("WindowsUnix_T2", 0.12),
                Recommendation("Adaptive_OpsConsole", 0.07),
            ],
        ),
    )
    monkeypatch.setattr(
        api,
        "find_similar_cases",
        lambda *_args, **_kwargs: [
            SimilarCase(
                "ADAPTIVE_ServiceDesk",
                0.92,
                "vpn issue resolved by service desk",
                {"Short_Description": "vpn issue resolved", "Assigned_Group": "ADAPTIVE_ServiceDesk"},
            ),
            SimilarCase(
                "WindowsUnix_T2",
                0.64,
                "linux authentication timeout",
                {"Short_Description": "linux auth timeout", "Assigned_Group": "WindowsUnix_T2"},
            ),
        ],
    )
    monkeypatch.setattr(api, "build_generation_prompt", lambda *_args, **_kwargs: "mock-prompt")
    monkeypatch.setattr(api, "generate_with_llm", lambda *_args, **_kwargs: generated)


def test_generate_endpoint_uses_llm_when_confident(monkeypatch, caplog):
    _mock_chain(
        monkeypatch,
        GeneratedRecommendation(
            best_workflow="ADAPTIVE_ServiceDesk",
            confidence=0.86,
            rationale="Historical pattern strongly matches service desk triage.",
            next_steps=["Assign to service desk", "Validate requester impact", "Track response SLA"],
            needs_human_review=False,
        ),
    )
    monkeypatch.setenv("LLM_MIN_CONFIDENCE", "0.55")

    with caplog.at_level("INFO", logger="workflow_recommender.audit"):
        response = client.post(
            "/incident-management/recommend/generate",
            json={
                "ticket": {
                    "Short_Description": "VPN not connecting",
                    "Detailed_Description": "MFA passed but tunnel drops",
                    "Description": "Remote user cannot connect",
                    "Service_Type": "User Service Restoration",
                    "Work_Log_Type": "13500",
                },
                "top_k": 3,
                "retrieved_case_mode": "full",
            },
        )

    assert response.status_code == 200
    body = response.json()
    assert body["decision_source"] == "llm"
    assert body["fallback_applied"] is False
    assert body["best_workflow"] == "ADAPTIVE_ServiceDesk"
    assert body["confidence"] == 0.8922
    assert body["llm_confidence"] == 0.86
    assert len(body["retrieved_cases"]) == 2
    assert body["retrieved_cases"][0]["record"]["Assigned_Group"] == "ADAPTIVE_ServiceDesk"

    audit_events = [json.loads(r.message) for r in caplog.records if r.name == "workflow_recommender.audit"]
    assert len(audit_events) >= 1
    event = audit_events[-1]
    assert event["event"] == "workflow_recommendation_decision"
    assert "prompt" in event
    assert "candidates" in event
    assert "retrieved_similar_chunks" in event
    assert "input_type" in event
    assert "final_decision" in event


def test_generate_endpoint_uses_valid_llm_workflow_when_confidence_low(monkeypatch):
    _mock_chain(
        monkeypatch,
        GeneratedRecommendation(
            best_workflow="WindowsUnix_T2",
            confidence=0.42,
            rationale="Uncertain due to mixed evidence.",
            next_steps=["Inspect VPN gateway logs", "Verify MFA policy", "Confirm tunnel recovery"],
            detailed_resolution_steps=[
                "Inspect the VPN gateway authentication and tunnel logs for the affected user.",
                "Verify that the user's MFA policy and group membership are current.",
                "Reconnect the user and confirm the VPN tunnel remains stable.",
            ],
            needs_human_review=True,
        ),
    )
    monkeypatch.setenv("LLM_MIN_CONFIDENCE", "0.70")

    response = client.post(
        "/incident-management/recommend/generate",
        json={
            "ticket": {
                "Short_Description": "VPN unstable",
                "Detailed_Description": "Intermittent disconnection",
                "Description": "Business impact medium",
                "Service_Type": "User Service Restoration",
                "Work_Log_Type": "13500",
            },
            "top_k": 3,
            "retrieved_case_mode": "minimal",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["fallback_applied"] is False
    assert body["decision_source"] == "llm_low_confidence"
    assert body["best_workflow"] == "WindowsUnix_T2"
    assert body["needs_human_review"] is True
    assert body["confidence"] == 0.5128
    assert body["llm_confidence"] == 0.42
    assert len(body["retrieved_cases"]) == 2
    assert body["retrieved_cases"][0]["record"] is None
    assert body["next_steps"] == ["Inspect VPN gateway logs", "Verify MFA policy", "Confirm tunnel recovery"]
    assert body["detailed_resolution_steps"] == [
        "Inspect the VPN gateway authentication and tunnel logs for the affected user.",
        "Verify that the user's MFA policy and group membership are current.",
        "Reconnect the user and confirm the VPN tunnel remains stable.",
    ]


def test_generate_endpoint_falls_back_when_llm_workflow_is_not_a_model_candidate(monkeypatch):
    _mock_chain(
        monkeypatch,
        GeneratedRecommendation(
            best_workflow="Invented_Workflow",
            confidence=0.98,
            rationale="Unverified workflow.",
            next_steps=["Initial check", "Collect logs", "Escalate"],
            needs_human_review=False,
        ),
    )

    response = client.post(
        "/incident-management/recommend/generate",
        json={
            "ticket": {
                "Short_Description": "VPN unstable",
                "Detailed_Description": "Intermittent disconnection",
                "Description": "Business impact medium",
                "Service_Type": "User Service Restoration",
                "Work_Log_Type": "13500",
            },
            "top_k": 3,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["fallback_applied"] is True
    assert body["decision_source"] == "classifier_fallback"
    assert body["best_workflow"] == "ADAPTIVE_ServiceDesk"
    assert "unsupported workflow" in body["rationale"]


def test_generate_endpoint_falls_back_when_llm_errors(monkeypatch):
    monkeypatch.setattr(api, "load_model", lambda *_args, **_kwargs: {"dummy": True})
    monkeypatch.setattr(
        api,
        "recommend",
        lambda *_args, **_kwargs: (
            "ADAPTIVE_ServiceDesk",
            [
                Recommendation("ADAPTIVE_ServiceDesk", 0.81),
                Recommendation("WindowsUnix_T2", 0.12),
                Recommendation("Adaptive_OpsConsole", 0.07),
            ],
        ),
    )
    monkeypatch.setattr(api, "find_similar_cases", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(api, "build_generation_prompt", lambda *_args, **_kwargs: "mock-prompt")

    def _raise_auth_error(*_args, **_kwargs):
        raise ValueError("Databricks auth failed (HTTP 403)")

    monkeypatch.setattr(api, "generate_with_llm", _raise_auth_error)
    monkeypatch.setenv("LLM_FALLBACK_ON_ERROR", "true")

    response = client.post(
        "/incident-management/recommend/generate",
        json={
            "ticket": {
                "Short_Description": "VPN unstable",
                "Detailed_Description": "Intermittent disconnection",
                "Description": "Business impact medium",
                "Service_Type": "User Service Restoration",
                "Work_Log_Type": "13500",
            },
            "top_k": 3,
            "retrieved_case_mode": "selected",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["fallback_applied"] is True
    assert body["decision_source"] == "classifier_fallback_error"
    assert body["best_workflow"] == "ADAPTIVE_ServiceDesk"
    assert body["needs_human_review"] is True
    assert body["llm_confidence"] == 0.0
    assert body["retrieved_cases"] == []


def _mock_classifier_and_llm_only(monkeypatch, capture: dict):
    """Mock everything except find_similar_cases, which is left to the caller
    so tests can assert on the `filters` kwarg it receives."""
    monkeypatch.setattr(api, "load_model", lambda *_args, **_kwargs: {"dummy": True})
    monkeypatch.setattr(
        api,
        "recommend",
        lambda *_args, **_kwargs: ("ADAPTIVE_ServiceDesk", [Recommendation("ADAPTIVE_ServiceDesk", 0.81)]),
    )
    monkeypatch.setattr(api, "build_generation_prompt", lambda *_args, **_kwargs: "mock-prompt")
    monkeypatch.setattr(
        api,
        "generate_with_llm",
        lambda *_args, **_kwargs: GeneratedRecommendation(
            best_workflow="ADAPTIVE_ServiceDesk",
            confidence=0.9,
            rationale="ok",
            next_steps=["a", "b", "c"],
            needs_human_review=False,
        ),
    )

    def _capture_find_similar_cases(*_args, **kwargs):
        capture["filters"] = kwargs.get("filters")
        return []

    monkeypatch.setattr(api, "find_similar_cases", _capture_find_similar_cases)


def test_generate_endpoint_passes_advanced_search_filters_to_retrieval(monkeypatch):
    captured: dict = {}
    _mock_classifier_and_llm_only(monkeypatch, captured)

    response = client.post(
        "/incident-management/recommend/generate",
        json={
            "ticket": {"Short_Description": "VPN not connecting"},
            "top_k": 3,
            "filters": {
                "assignment_group": ["Network Support", "Database Team"],
                "ci": ["DEV-001"],
                "customer_name": [],
            },
        },
    )

    assert response.status_code == 200
    assert captured["filters"] == {
        "assigned_group": ["Network Support", "Database Team"],
        "ci": ["DEV-001"],
        "customer_organization": [],
    }
    body = response.json()
    assert body["filters_applied"] == {
        "assigned_group": ["Network Support", "Database Team"],
        "ci": ["DEV-001"],
    }


def test_generate_endpoint_omits_filters_applied_when_none_provided(monkeypatch):
    captured: dict = {}
    _mock_classifier_and_llm_only(monkeypatch, captured)

    response = client.post(
        "/incident-management/recommend/generate",
        json={"ticket": {"Short_Description": "VPN not connecting"}, "top_k": 3},
    )

    assert response.status_code == 200
    assert captured["filters"] is None
    assert response.json()["filters_applied"] == {}


def test_incident_recommend_endpoint_fetches_from_ar_api_and_applies_filters(monkeypatch):
    captured: dict = {}
    _mock_classifier_and_llm_only(monkeypatch, captured)

    def _fake_get_incident(incident_number: str):
        assert incident_number == "INC000004609554"
        return {"values": {"Summary": "VPN not connecting"}}

    def _fake_map_ticket(raw: dict, incident_number: str):
        return {"Incident_Number": incident_number, "Short_Description": raw["values"]["Summary"]}

    monkeypatch.setattr(api.ar_client, "get_incident_by_number", _fake_get_incident)
    monkeypatch.setattr(api.ar_client, "map_incident_to_ticket", _fake_map_ticket)

    response = client.get(
        "/incident-management/incident/INC000004609554/recommend",
        params={"assignment_group": "Network Support, Database Team", "ci": "DEV-001"},
    )

    assert response.status_code == 200
    assert captured["filters"] == {
        "assigned_group": ["Network Support", "Database Team"],
        "ci": ["DEV-001"],
        "customer_organization": [],
    }
    body = response.json()
    assert body["filters_applied"] == {
        "assigned_group": ["Network Support", "Database Team"],
        "ci": ["DEV-001"],
    }


def test_incident_recommend_endpoint_returns_502_on_ar_api_failure(monkeypatch):
    def _fail(*_args, **_kwargs):
        raise ValueError("AR API credentials are not configured.")

    monkeypatch.setattr(api.ar_client, "get_incident_by_number", _fail)

    response = client.get("/incident-management/incident/INC000004609554/recommend")

    assert response.status_code == 502
    assert "INC000004609554" in response.json()["detail"]


def test_generate_endpoint_passes_explicit_retrieval_mode(monkeypatch):
    _mock_chain(
        monkeypatch,
        GeneratedRecommendation(
            best_workflow="ADAPTIVE_ServiceDesk",
            confidence=0.86,
            rationale="Historical pattern strongly matches service desk triage.",
            next_steps=["Assign to service desk", "Validate requester impact", "Track response SLA"],
            needs_human_review=False,
        ),
    )
    seen = {}

    def _capture_find_similar_cases(*_args, **kwargs):
        seen.update(kwargs)
        return [
            SimilarCase(
                "ADAPTIVE_ServiceDesk",
                0.92,
                "vpn issue resolved by service desk",
                {"Short_Description": "vpn issue resolved", "Assigned_Group": "ADAPTIVE_ServiceDesk"},
            )
        ]

    monkeypatch.setattr(api, "find_similar_cases", _capture_find_similar_cases)

    response = client.post(
        "/incident-management/recommend/generate",
        json={
            "ticket": {
                "Description": "Business impact medium",
                "Work_Log_Type": "13500",
            },
            "top_k": 3,
            "retrieval_mode": "tfidf",
        },
    )

    assert response.status_code == 200
    assert seen["retrieval_mode"] == "tfidf"


def _generated_response_for_auto_route():
    return api.GeneratedRecommendationResponse(
        best_workflow="ADAPTIVE_ServiceDesk",
        confidence=0.9,
        incident_summary="VPN connection issue",
        rationale="Matches service desk history.",
        next_steps=["Review VPN access", "Check MFA", "Escalate if unresolved"],
        detailed_resolution_steps=["Review VPN access", "Check MFA", "Escalate if unresolved"],
        needs_human_review=True,
        fallback_applied=False,
        decision_source="llm",
        llm_confidence=0.9,
        model_recommendations=[api.RecommendationItem(workflow="ADAPTIVE_ServiceDesk", confidence=0.9)],
        retrieved_cases=[],
    )


@pytest.mark.parametrize(
    ("source", "expected_model_path"),
    [
        ("Remedy", api.DEFAULT_MODEL_PATH),
        ("IPCenter", api.IPCENTER_MODEL_PATH),
    ],
)
def test_auto_generate_routes_to_detected_source_model(monkeypatch, source, expected_model_path):
    classification = api.IncidentSourceResponse(
        incident_number="INC000005423710" if source == "Remedy" else "2235050",
        source=source,
        confidence=1.0,
        method="reference_lookup",
        verified=True,
    )
    classified_values = {}
    generation_call = {}

    def _classify(**values):
        classified_values.update(values)
        return classification

    def _generate(ticket, top_k, retrieval_mode, retrieved_case_mode, filters, model_path):
        generation_call.update(
            ticket=ticket,
            top_k=top_k,
            retrieval_mode=retrieval_mode,
            retrieved_case_mode=retrieved_case_mode,
            filters=filters,
            model_path=model_path,
        )
        return _generated_response_for_auto_route()

    monkeypatch.setattr(api, "classify_incident_source_endpoint", _classify)
    monkeypatch.setattr(api, "_build_generated_recommendation", _generate)

    response = client.post(
        "/incident-management/recommend/generate/auto",
        json={
            "ticket": {
                "Incident_Number": classification.incident_number,
                "Short_Description": "VPN connection issue",
                "Detailed_Description": "VPN disconnects after MFA",
            },
            "top_k": 3,
            "retrieval_mode": "tfidf",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["source"] == source
    assert body["source_verified"] is True
    assert body["best_workflow"] == "ADAPTIVE_ServiceDesk"
    assert classified_values["incident_number"] == classification.incident_number
    assert classified_values["summary"] == "VPN connection issue"
    assert classified_values["detailed_description"] == "VPN disconnects after MFA"
    assert generation_call["model_path"] == expected_model_path
    assert generation_call["retrieval_mode"] == "tfidf"


def test_auto_generate_returns_conflict_for_unknown_source(monkeypatch):
    classification = api.IncidentSourceResponse(
        incident_number=None,
        input_text="unrecognized issue",
        source="Unknown",
        confidence=0.0,
        method="unknown",
        verified=False,
    )
    monkeypatch.setattr(api, "classify_incident_source_endpoint", lambda **_values: classification)
    monkeypatch.setattr(
        api,
        "_build_generated_recommendation",
        lambda *_args, **_kwargs: pytest.fail("generation must not run for an unknown source"),
    )

    response = client.post(
        "/incident-management/recommend/generate/auto",
        json={"ticket": {"Short_Description": "unrecognized issue"}},
    )

    assert response.status_code == 409
    assert response.json()["detail"]["source"] == "Unknown"
    assert response.json()["detail"]["requires_source_selection"] is True


@pytest.mark.parametrize("retrieval_mode", ["auto", "faiss", "tfidf"])
def test_generate_endpoint_accepts_retrieval_modes(monkeypatch, retrieval_mode):
    _mock_chain(
        monkeypatch,
        GeneratedRecommendation(
            best_workflow="ADAPTIVE_ServiceDesk",
            confidence=0.86,
            rationale="Historical pattern strongly matches service desk triage.",
            next_steps=["Assign to service desk", "Validate requester impact", "Track response SLA"],
            needs_human_review=False,
        ),
    )

    response = client.post(
        "/incident-management/recommend/generate",
        json={
            "ticket": {
                "Description": "Business impact medium",
                "Work_Log_Type": "13500",
            },
            "top_k": 3,
            "retrieval_mode": retrieval_mode,
        },
    )

    assert response.status_code == 200
