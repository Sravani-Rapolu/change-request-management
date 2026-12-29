"""The Remedy bundle is slimmed to {model, text_columns, target_column, reference_labels}:
no reference corpus, records, embeddings or FAISS index. These tests run the real
classifier/retrieval/classification code against that bundle shape, with Databricks, the AR
API and the LLM mocked."""

import pytest
from fastapi.testclient import TestClient
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from unittest.mock import Mock

import src.api as api
from src import config, vector_search
from src.llm import GeneratedRecommendation

client = TestClient(api.app)

TEXTS = ["vpn tunnel drops after mfa", "vpn connection timeout", "disk usage high on linux volume", "linux disk full alert"]
LABELS = ["Network", "Network", "WindowsUnix_T2", "WindowsUnix_T2"]


@pytest.fixture(autouse=True)
def slim_bundle_with_databricks_only(monkeypatch):
    pipeline = Pipeline([("tfidf", TfidfVectorizer()), ("clf", LogisticRegression())]).fit(TEXTS, LABELS)
    slim_bundle = {
        "model": pipeline,
        "text_columns": ["Short_Description", "Description"],
        "target_column": "Assigned_Group",
        "reference_labels": LABELS,
    }
    monkeypatch.setattr(api, "_get_model_bundle", lambda *_args: slim_bundle)
    monkeypatch.setattr(config, "LOCAL_VECTOR_SEARCH_ENABLED", False)
    monkeypatch.setattr(config, "USE_DATABRICKS_VECTOR_SEARCH", True)
    monkeypatch.setattr(vector_search, "is_configured", lambda source="Remedy": True)

    settings = vector_search.index_settings("Remedy")
    row = {settings["workflow_column"]: "Network", settings["text_column"]: "vpn issue resolved", "_score": 0.9}
    monkeypatch.setattr(vector_search, "query_similar_rows", Mock(return_value=[row]))
    monkeypatch.setattr(vector_search, "best_similarity_score", lambda _text, source="Remedy": 0.8 if source == "Remedy" else 0.1)
    monkeypatch.setattr(vector_search, "incident_number_exists", lambda *_args, **_kwargs: False)

    monkeypatch.setattr(api, "build_generation_prompt", lambda *_args, **_kwargs: "mock-prompt")
    monkeypatch.setattr(
        api,
        "generate_with_llm",
        lambda *_args, **_kwargs: GeneratedRecommendation(
            best_workflow="Network",
            confidence=0.9,
            rationale="ok",
            next_steps=["a", "b", "c"],
            needs_human_review=False,
        ),
    )


def test_generate_with_text_uses_classifier_and_databricks_cases():
    response = client.post(
        "/incident-management/recommend/generate",
        json={"ticket": {"Short_Description": "vpn tunnel drops"}, "retrieval_mode": "auto"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["best_workflow"] == "Network"
    assert body["retrieved_cases"][0]["source"] == "databricks"


def test_recommend_with_only_incident_number_returns_422_with_guidance():
    response = client.post("/incident-management/recommend", json={"ticket": {"Incident_Number": "INC000001"}})
    assert response.status_code == 422
    assert "incident_number}/recommend" in response.json()["detail"]


def test_generate_with_only_incident_number_returns_422():
    response = client.post(
        "/incident-management/recommend/generate", json={"ticket": {"Incident_Number": "INC000001"}}
    )
    assert response.status_code == 422


def test_auto_classifies_remedy_by_text_scores_without_local_corpus():
    response = client.post(
        "/incident-management/recommend/generate/auto",
        json={"ticket": {"Short_Description": "vpn tunnel drops"}},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "Remedy"
    assert body["best_workflow"] == "Network"


def test_auto_with_unsynced_remedy_incident_number_falls_back_to_pattern_not_409():
    response = client.post(
        "/incident-management/recommend/generate/auto",
        json={"ticket": {"Incident_Number": "INC000001"}},
    )
    # Classified as Remedy by naming pattern (so not the 409 "ambiguous source" response);
    # the ID-only ticket then fails the same text validation as /recommend/generate.
    assert response.status_code == 422


def test_incident_get_route_uses_ar_ticket_and_pattern_classification(monkeypatch):
    monkeypatch.setattr(api.ar_client, "get_incident_by_number", lambda number: {"values": {"Summary": "vpn tunnel drops"}})
    monkeypatch.setattr(
        api.ar_client,
        "map_incident_to_ticket",
        lambda raw, number: {"Incident_Number": number, "Short_Description": raw["values"]["Summary"]},
    )
    response = client.get("/incident-management/incident/INC000001/recommend")
    assert response.status_code == 200
    body = response.json()
    assert body["best_workflow"] == "Network"
    assert body["retrieved_cases"][0]["source"] == "databricks"


def test_incident_get_route_unknown_id_format_returns_404():
    response = client.get("/incident-management/incident/ABC-1/recommend")
    assert response.status_code == 404
