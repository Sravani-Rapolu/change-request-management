import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def raw_api(monkeypatch, request):
    overrides = getattr(request, "param", None)
    if overrides is not None:
        for name in (
            "DATABRICKS_HOST", "DATABRICKS_TOKEN_SECRET_NAME",
            "AZURE_KEY_VAULT_URL", "AZURE_MANAGED_IDENTITY_CLIENT_ID",
            "DATABRICKS_ENDPOINT_URL", "DATABRICKS_BASE_URL", "LLM_MODEL",
            "CHANGE_MANAGEMENT_DATABRICKS_HOST", "CHANGE_MANAGEMENT_DATABRICKS_TOKEN_SECRET_NAME",
            "CHANGE_MANAGEMENT_AZURE_KEY_VAULT_URL", "CHANGE_MANAGEMENT_AZURE_MANAGED_IDENTITY_CLIENT_ID",
            "CHANGE_MANAGEMENT_DATABRICKS_ENDPOINT_URL", "CHANGE_MANAGEMENT_DATABRICKS_BASE_URL",
            "CHANGE_MANAGEMENT_LLM_MODEL", "CHANGE_MANAGEMENT_DATABRICKS_TOKEN",
            "CHANGE_MANAGEMENT_IPCENTRE_VECTOR_SEARCH_ENDPOINT",
            "CHANGE_MANAGEMENT_IPCENTRE_VECTOR_SEARCH_INDEX",
            "CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_ENDPOINT",
            "CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_INDEX",
            "MOP_VECTOR_SEARCH_ENDPOINT",
            "MOP_VECTOR_SEARCH_INDEX",
        ):
            monkeypatch.delenv(name, raising=False)
        for name, value in overrides.items():
            monkeypatch.setenv(name, value)
        monkeypatch.delitem(sys.modules, "changemanagement.src.config", raising=False)
    vector_package = ModuleType("databricks.vector_search")
    vector_client = ModuleType("databricks.vector_search.client")
    vector_client.VectorSearchClient = Mock()
    monkeypatch.setitem(sys.modules, "databricks.vector_search", vector_package)
    monkeypatch.setitem(sys.modules, "databricks.vector_search.client", vector_client)
    path = Path(__file__).resolve().parents[1] / "legacy_engine" / "mop_api.py"
    spec = importlib.util.spec_from_file_location("remedy_api_under_test", path)
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, module)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def api(raw_api, monkeypatch):
    monkeypatch.setattr(raw_api, "_get_databricks_token", Mock(return_value="test-token"))
    return raw_api


@pytest.mark.parametrize(
    "raw_api, expected_host, expected_vault, expected_identity, expected_secret",
    [
        (
            {
                "APP_ENV": environment,
                "DATABRICKS_HOST": "https://incident.azuredatabricks.net",
                "DATABRICKS_TOKEN_SECRET_NAME": "kv-incident-databricks-token",
                "AZURE_KEY_VAULT_URL": "https://unrelated.vault.azure.net/",
                "AZURE_MANAGED_IDENTITY_CLIENT_ID": "unrelated-identity",
                "DATABRICKS_ENDPOINT_URL": "https://incident.azuredatabricks.net/serving-endpoints/incident/invocations",
                "DATABRICKS_BASE_URL": "https://incident.azuredatabricks.net/serving-endpoints",
                "LLM_MODEL": "incident-model",
                "DATABRICKS_TOKEN": "unrelated-token",
            },
            "https://adb-344121057647861.1.azuredatabricks.net" if production
            else "https://adb-1462901406681772.12.azuredatabricks.net",
            "https://azukvmcpeoprod01.vault.azure.net/" if production
            else "https://azukvmcpeononprod01.vault.azure.net/",
            "89c293c4-0f59-4529-ad18-b6bc7dd5f129" if production
            else "9fabbf82-2c96-4e3e-8b63-d399928bb2a1",
            "CHANGE-MANAGEMENT-DATABRICKS-TOKEN" if production else "CHANGE-DATABRICKS-TOKEN",
        )
        for environment, production in (
            ("development", False), ("nonprod", False),
            ("prod", True), ("production", True),
        )
    ] + [
        (
            {
                "APP_ENV": "prod",
                "CHANGE_MANAGEMENT_DATABRICKS_HOST": "https://override.azuredatabricks.net",
                "CHANGE_MANAGEMENT_AZURE_KEY_VAULT_URL": "https://override.vault.azure.net/",
                "CHANGE_MANAGEMENT_AZURE_MANAGED_IDENTITY_CLIENT_ID": "override-identity",
                "CHANGE_MANAGEMENT_DATABRICKS_TOKEN_SECRET_NAME": "override-token-secret",
            },
            "https://override.azuredatabricks.net",
            "https://override.vault.azure.net/",
            "override-identity",
            "override-token-secret",
        ),
    ],
    indirect=["raw_api"],
)
def test_runtime_uses_selected_config(
    raw_api, monkeypatch, expected_host, expected_vault, expected_identity, expected_secret,
):
    assert raw_api.DATABRICKS_HOST == expected_host
    assert raw_api.AZURE_KEY_VAULT_URL == expected_vault
    assert raw_api.AZURE_MANAGED_IDENTITY_CLIENT_ID == expected_identity
    assert raw_api.DATABRICKS_TOKEN_SECRET_NAME == expected_secret
    assert raw_api.DATABRICKS_TOKEN_SECRET_NAMES == [expected_secret]
    assert raw_api.LLM_MODEL == "databricks-claude-sonnet-4-5"
    ipcentre_config_path = Path(__file__).resolve().parents[1] / "ipcentre_rag" / "config.py"
    spec = importlib.util.spec_from_file_location("ipcentre_config_under_test", ipcentre_config_path)
    ipcentre_config = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ipcentre_config)
    assert ipcentre_config.DATABRICKS_HOST == expected_host
    assert ipcentre_config.DATABRICKS_BASE_URL == f"{expected_host}/serving-endpoints"
    assert ipcentre_config.LLM_MODEL == raw_api.LLM_MODEL
    assert ipcentre_config.DATABRICKS_TOKEN == ""
    monkeypatch.setitem(sys.modules, "ipcentre_rag.config", ipcentre_config)
    generator_path = ipcentre_config_path.with_name("llm_generator.py")
    generator_spec = importlib.util.spec_from_file_location("ipcentre_rag.llm_generator", generator_path)
    generator_module = importlib.util.module_from_spec(generator_spec)
    generator_spec.loader.exec_module(generator_module)
    ipcentre_workspace_client = Mock()
    ipcentre_client_config = Mock()
    monkeypatch.setattr(generator_module, "WorkspaceClient", ipcentre_workspace_client)
    monkeypatch.setattr(generator_module, "Config", ipcentre_client_config)
    generator_module.IpcentreMopGenerator(token="change-management-vault-token")
    ipcentre_client_config.assert_called_once_with(
        host=expected_host, token="change-management-vault-token",
    )
    ipcentre_workspace_client.assert_called_once_with(config=ipcentre_client_config.return_value)
    monkeypatch.setattr(raw_api, "_get_databricks_token", Mock(return_value="test-token"))
    workspace_client = Mock()
    monkeypatch.setattr(raw_api, "WorkspaceClient", workspace_client)
    client_config = Mock()
    monkeypatch.setattr(raw_api, "Config", client_config)
    monkeypatch.setattr(raw_api, "VECTOR_SEARCH_ENDPOINT", "test-remedy-endpoint")
    monkeypatch.setattr(raw_api, "VECTOR_SEARCH_INDEX", "test_catalog.test_schema.test_remedy_index")

    raw_api._ensure_initialized()
    raw_api.get_databricks_client()

    raw_api.VectorSearchClient.assert_called_once_with(
        workspace_url=expected_host, personal_access_token="test-token",
    )
    assert client_config.call_args.kwargs["host"] == expected_host
    workspace_client.assert_called_once_with(config=client_config.return_value)


def test_key_vault_token_ignores_environment_override_and_is_cached(raw_api, monkeypatch):
    monkeypatch.setenv("DATABRICKS_TOKEN", "environment-test-token")
    secret_client = Mock()
    secret_client.return_value.get_secret.return_value.value = "vault-test-token"
    monkeypatch.setattr(raw_api, "SecretClient", secret_client)
    monkeypatch.setattr(raw_api, "ChainedTokenCredential", Mock())

    assert raw_api._get_databricks_token() == "vault-test-token"
    assert raw_api._get_databricks_token() == "vault-test-token"
    secret_client.assert_called_once_with(
        vault_url=raw_api.AZURE_KEY_VAULT_URL,
        credential=raw_api.ChainedTokenCredential.return_value,
    )
    secret_client.return_value.get_secret.assert_called_once_with(
        raw_api.DATABRICKS_TOKEN_SECRET_NAMES[0],
    )


@pytest.mark.parametrize("vault_error", [None, RuntimeError("vault unavailable")])
def test_key_vault_failure_never_falls_back_to_environment(raw_api, monkeypatch, vault_error):
    monkeypatch.setenv("DATABRICKS_TOKEN", "environment-test-token")
    secret_client = Mock()
    secret_client.return_value.get_secret.return_value.value = ""
    secret_client.return_value.get_secret.side_effect = vault_error
    monkeypatch.setattr(raw_api, "SecretClient", secret_client)
    monkeypatch.setattr(raw_api, "ChainedTokenCredential", Mock())

    with pytest.raises(raw_api.HTTPException) as error:
        raw_api._get_databricks_token()
    assert error.value.status_code == 500
    assert not raw_api._databricks_token
    secret_client.return_value.get_secret.assert_called_once_with(raw_api.DATABRICKS_TOKEN_SECRET_NAME)


def test_key_vault_client_is_created_once_and_reused_across_retries(raw_api, monkeypatch):
    secret_client = Mock()
    secret_client.return_value.get_secret.side_effect = [
        RuntimeError("transient"),
        RuntimeError("transient"),
        Mock(value="vault-test-token"),
    ]
    credential = Mock()
    monkeypatch.setattr(raw_api, "SecretClient", secret_client)
    monkeypatch.setattr(raw_api, "ChainedTokenCredential", credential)
    monkeypatch.setattr(raw_api, "DATABRICKS_TOKEN_SECRET_NAMES", ["CHANGE-DATABRICKS-TOKEN"])

    for _ in range(2):
        with pytest.raises(raw_api.HTTPException):
            raw_api._get_databricks_token()
    assert raw_api._get_databricks_token() == "vault-test-token"

    secret_client.assert_called_once()
    credential.assert_called_once()
    assert raw_api.get_keyvault_client() is secret_client.return_value


def test_databricks_workspace_client_is_reused(api, monkeypatch):
    workspace_client = Mock()
    monkeypatch.setattr(api, "WorkspaceClient", workspace_client)

    first = api.get_databricks_client()
    second = api.get_databricks_client()

    assert first is second is workspace_client.return_value
    workspace_client.assert_called_once()


def search_result(columns, rows):
    return {
        "manifest": {"columns": [{"name": name} for name in columns]},
        "result": {"data_array": rows},
    }


def test_managed_search_preserves_retrieval_contract(api):
    index = api.VectorSearchClient.return_value.get_index.return_value
    index.similarity_search.return_value = search_result(
        api.VECTOR_SEARCH_COLUMNS + ["score"],
        [["MOP content", "prechecks", "firewall", "CRQ1", "panorama", "dc2", 0.91]],
    )

    assert api.retrieve("firewall change") == [{
        "chunk_text": "MOP content",
        "section": "prechecks",
        "change_type": "firewall",
        "change_id": "CRQ1",
        "tool": "panorama",
        "environment": "dc2",
        "score": 0.91,
    }]
    index.similarity_search.assert_called_once_with(
        query_text="firewall change", columns=api.VECTOR_SEARCH_COLUMNS, num_results=6,
    )
    api.VectorSearchClient.assert_called_once_with(
        workspace_url=api.DATABRICKS_HOST, personal_access_token="test-token",
    )
    api.VectorSearchClient.return_value.get_index.assert_called_once_with(
        endpoint_name=api.VECTOR_SEARCH_ENDPOINT, index_name=api.VECTOR_SEARCH_INDEX,
    )
    assert not hasattr(api, "faiss_index")
    assert not hasattr(api, "EMBEDDINGS_CACHE")
    assert not hasattr(api, "RAG_CSV")


def test_search_uses_manifest_order_and_optional_metadata_defaults(api):
    index = api.VectorSearchClient.return_value.get_index.return_value
    index.similarity_search.return_value = search_result(
        ["change_id", "score", "chunk_text", "change_type", "section"],
        [["CRQ2", 0.8, "content", "network", "execution"]],
    )
    row = api.retrieve("network change")[0]
    assert row["chunk_text"] == "content"
    assert row["change_id"] == "CRQ2"
    assert row["score"] == 0.8
    assert row["tool"] == row["environment"] == "Unknown"


def test_filters_top_k_empty_results_and_reused_connection(api):
    index = api.VectorSearchClient.return_value.get_index.return_value
    index.similarity_search.return_value = search_result(api.VECTOR_SEARCH_COLUMNS + ["score"], [])
    filters = {"section": "prechecks", "change_type": "firewall"}
    assert api.retrieve("query", top_k=2, filters_json=json.dumps(filters)) == []
    index.similarity_search.assert_called_once_with(
        query_text="query", columns=api.VECTOR_SEARCH_COLUMNS, num_results=2, filters=filters,
    )
    assert api.retrieve("next query") == []
    assert api.VectorSearchClient.call_count == 1
    assert api._get_databricks_token.call_count == 1


@pytest.mark.parametrize(
    "raw_api, expected_endpoint, expected_index",
    [
        ({"APP_ENV": "development"}, "chg_worklog_vs_endpoint", "dev_landing_dlh_eo.daie.chg_worklog_index"),
        ({"APP_ENV": "nonprod"}, "chg_worklog_vs_endpoint", "dev_landing_dlh_eo.daie.chg_worklog_index"),
        ({"APP_ENV": "prod"}, "", ""),
        ({"APP_ENV": "production"}, "", ""),
    ],
    indirect=["raw_api"],
)
def test_remedy_index_config_is_environment_specific(raw_api, expected_endpoint, expected_index):
    assert raw_api.VECTOR_SEARCH_ENDPOINT == expected_endpoint
    assert raw_api.VECTOR_SEARCH_INDEX == expected_index


@pytest.mark.parametrize(
    "raw_api",
    [{
        "APP_ENV": "nonprod",
        "CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_ENDPOINT": "configured-endpoint",
        "CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_INDEX": "catalog.schema.configured-index",
    }],
    indirect=True,
)
def test_remedy_profile_overrides_and_legacy_environment_overrides(raw_api, monkeypatch):
    assert raw_api.VECTOR_SEARCH_ENDPOINT == "configured-endpoint"
    assert raw_api.VECTOR_SEARCH_INDEX == "catalog.schema.configured-index"

    monkeypatch.setenv("MOP_VECTOR_SEARCH_ENDPOINT", "legacy-endpoint")
    monkeypatch.setenv("MOP_VECTOR_SEARCH_INDEX", "catalog.schema.legacy-index")
    path = Path(__file__).resolve().parents[1] / "legacy_engine" / "mop_api.py"
    spec = importlib.util.spec_from_file_location("legacy_remedy_override_test", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.VECTOR_SEARCH_ENDPOINT == "legacy-endpoint"
    assert module.VECTOR_SEARCH_INDEX == "catalog.schema.legacy-index"


@pytest.mark.parametrize("raw_api", [{"APP_ENV": "prod"}], indirect=["raw_api"])
def test_remedy_search_fails_closed_when_prod_index_is_unconfigured(raw_api):
    with pytest.raises(raw_api.HTTPException) as error:
        raw_api._ensure_initialized()
    assert error.value.status_code == 503
    assert "not configured" in error.value.detail


def test_ipcentre_managed_search_uses_ann_and_filters_index_rows(api):
    index = api.VectorSearchClient.return_value.get_index.return_value
    index.similarity_search.return_value = search_result(
        api.IPCENTRE_VECTOR_SEARCH_COLUMNS + ["score"],
        [[
            "chunk-1", "MOP header\nRun the approved validation command.", "CHG0049590",
            "validation", "Software Upgrade & Patching", "Upgrade core switch", "DAL",
            2025, "Allegion", "nonprod", "CHG0049590.docx", "sharepoint/path", 32,
            "Allegion", "sharepoint_mop", 0.71,
        ]],
    )

    matches = api._retrieve_ipcentre_matches("upgrade core switch", top_k=5)

    assert matches[0]["chunk_id"] == "chunk-1"
    assert matches[0]["change_id"] == "CHG0049590"
    assert matches[0]["section"] == "validation"
    assert matches[0]["score"] == 0.71
    index.similarity_search.assert_called_once_with(
        query_text="upgrade core switch",
        columns=api.IPCENTRE_VECTOR_SEARCH_COLUMNS,
        num_results=5 * api.TOP_N_PER_SECTION,
        query_type="ANN",
        filters={"customer": "Allegion", "source_type": "sharepoint_mop"},
    )
    api.VectorSearchClient.return_value.get_index.assert_called_once_with(
        endpoint_name="ipcentre_mop_vs_endpoint",
        index_name="dev_landing_dlh_eo.daie.ipcentre_mop_index",
    )


def test_ipcentre_chunks_map_to_generator_sections_and_shared_response(api):
    matches = [
        {"chunk_text": f"{section} chunk {number}", "section": section, "score": 0.8}
        for section, number in (
            ("overview", 1), ("risk", 1), ("prechecks", 1), ("execution", 1),
            ("rollback", 1), ("validation", 1), ("communication", 1),
            ("prechecks", 2), ("prechecks", 3), ("prechecks", 4),
        )
    ]

    sections = api._ipcentre_matches_to_sections(matches)
    retrieved = api._ipcentre_matches_to_retrieved(matches)

    assert sections["change_description"] == ["overview chunk 1"]
    assert sections["risk_assessment"] == ["risk chunk 1"]
    assert sections["prechecks"] == ["prechecks chunk 1", "prechecks chunk 2", "prechecks chunk 3"]
    assert sections["implementation"] == ["execution chunk 1"]
    assert sections["backout"] == ["rollback chunk 1"]
    assert sections["validation"] == ["validation chunk 1"]
    assert len(retrieved) == len(matches)
    assert retrieved[0]["section"] == "change_description"
    assert retrieved[0]["chunk_text"] == "[Section: change_description]\noverview chunk 1"


def test_ipcentre_generation_passes_databricks_sections_to_generator(api, monkeypatch):
    matches = [{
        "chunk_text": "Historical execution chunk",
        "change_id": "CHG12345",
        "change_type": "Software Upgrade & Patching",
        "section": "execution",
        "score": 0.72,
    }]
    retrieve_matches = Mock(return_value=matches)
    generator = Mock()
    generator.generate.return_value = {"description": "generated"}
    monkeypatch.setattr(api, "_retrieve_ipcentre_matches", retrieve_matches)
    monkeypatch.setattr(api, "_get_ipcentre_generator", Mock(return_value=generator))
    monkeypatch.setattr(api, "validate_generated_mop", Mock(return_value={"missing": []}))

    generated, validation, returned_matches = api._generate_ipcentre_content(
        "Upgrade switch", "Maintenance window details", 4, "Reduce risk",
    )

    retrieve_matches.assert_called_once_with("Upgrade switch\nMaintenance window details", top_k=4)
    generator.generate.assert_called_once()
    assert generator.generate.call_args.args[2]["implementation"] == ["Historical execution chunk"]
    assert generator.generate.call_args.args[:2] == ("Upgrade switch", "Maintenance window details")
    assert generated == {"description": "generated"}
    assert validation == {"missing": []}
    assert returned_matches == matches


@pytest.mark.parametrize(
    "raw_api, environment, expected_endpoint, expected_index",
    [
        ({"APP_ENV": "development"}, "development", "ipcentre_mop_vs_endpoint", "dev_landing_dlh_eo.daie.ipcentre_mop_index"),
        ({"APP_ENV": "nonprod"}, "nonprod", "ipcentre_mop_vs_endpoint", "dev_landing_dlh_eo.daie.ipcentre_mop_index"),
        ({"APP_ENV": "prod"}, "prod", "", ""),
        ({"APP_ENV": "production"}, "production", "", ""),
    ],
    indirect=["raw_api"],
)
def test_ipcentre_index_config_is_environment_specific(
    raw_api, environment, expected_endpoint, expected_index,
):
    assert raw_api.IPCENTRE_VECTOR_SEARCH_ENDPOINT == expected_endpoint
    assert raw_api.IPCENTRE_VECTOR_SEARCH_INDEX == expected_index


@pytest.mark.parametrize("raw_api", [{"APP_ENV": "prod"}], indirect=["raw_api"])
def test_ipcentre_search_fails_closed_when_prod_index_is_unconfigured(raw_api):
    with pytest.raises(raw_api.HTTPException) as error:
        raw_api._ensure_ipcentre_initialized()
    assert error.value.status_code == 503
    assert "not configured" in error.value.detail


def test_failed_initialization_can_be_retried(api):
    client = api.VectorSearchClient.return_value
    client.get_index.side_effect = RuntimeError("index unavailable")
    with pytest.raises(RuntimeError, match="index unavailable"):
        api._ensure_initialized()
    assert api._initialized is False
    client.get_index.side_effect = None
    api._ensure_initialized()
    assert api._initialized is True


def test_health_preserves_response_fields(api):
    index = api.VectorSearchClient.return_value.get_index.return_value
    index.describe.return_value = {"status": {"indexed_row_count": 123}}
    response = TestClient(api.app).get("/change-management/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok", "chunks_loaded": 123, "model": api.LLM_MODEL,
        "databricks_configured": True,
    }


def test_recipient_fields_are_additive_and_response_schema_is_unchanged(api):
    assert set(api.MOPRequest.model_fields) == {
        "summary", "description", "business_justification", "template", "poc",
        "change_type", "change_form", "top_k", "to", "cc", "bcc",
    }
    assert api.MOPRequest(summary="change").top_k == 6
    assert set(api.MOPResponse.model_fields) == {
        "mop", "implementer_notes", "confidence", "structure", "validation",
        "top_retrieval_matches", "ai_review_checklist",
    }
    routes = api.app.openapi()["paths"]
    assert "/change-management/generate-mop" in routes
    assert "/change-management/mop-feedback" in routes


@pytest.mark.parametrize("encoding", ["json", "form"])
@pytest.mark.parametrize("description", ["", "Deny TCP 80 and 443 using the FTD GUI."])
def test_firewall_generation_without_change_form(api, monkeypatch, encoding, description):
    retrieve = Mock(return_value=[])
    generate_answer = Mock(return_value="Firewall MOP")
    response_body = {
        "mop": "Firewall MOP",
        "implementer_notes": "",
        "confidence": {
            "score": 0, "cosine_score": 0, "label": "Low",
            "top_score": 0, "avg_score": 0, "section_diversity": 0,
            "reasons": [], "improvement_tips": [],
        },
        "structure": {"score": 0, "sections_found": 0, "sections_expected": 7},
        "validation": {"score": 0, "checks": {}},
        "top_retrieval_matches": [],
        "ai_review_checklist": [],
    }
    monkeypatch.setattr(api, "retrieve", retrieve)
    monkeypatch.setattr(api, "compute_confidence", Mock(return_value={}))
    monkeypatch.setattr(api, "generate_answer", generate_answer)
    monkeypatch.setattr(api, "build_mop_response", Mock(return_value=response_body))
    payload = {
        "summary": "Cisco FTD: deny specified sources to destinations on TCP 80 and 443.",
        "description": description,
        "change_type": "Firewall",
        "poc": "NOC Team",
    }

    response = TestClient(api.app).post(
        "/change-management/generate-mop",
        **{("json" if encoding == "json" else "data"): payload},
    )

    assert response.status_code == 200, response.text
    assert response.json() == response_body
    query = retrieve.call_args.args[0]
    assert payload["summary"] in query
    assert description in query
    assert "Change Type: Firewall" in query
    generate_answer.assert_called_once()


def test_firewall_generation_propagates_change_form_parse_error(api, monkeypatch):
    async def reject_upload(_upload):
        raise api.HTTPException(status_code=400, detail="Unable to read Change Form Excel file")

    retrieve = Mock()
    generate_answer = Mock()
    monkeypatch.setattr(api, "_extract_change_form_excerpt", reject_upload)
    monkeypatch.setattr(api, "retrieve", retrieve)
    monkeypatch.setattr(api, "generate_answer", generate_answer)

    response = TestClient(api.app).post(
        "/change-management/generate-mop",
        data={
            "summary": "Firewall rule update",
            "description": "See attached rules",
            "change_type": "Firewall",
        },
        files={"change_form_file": ("rules.xlsx", b"invalid workbook", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Unable to read Change Form Excel file"
    retrieve.assert_not_called()
    generate_answer.assert_not_called()


@pytest.mark.parametrize("change_type", ["General", "DNS"])
def test_non_firewall_generation_still_requires_description(api, change_type):
    response = TestClient(api.app).post(
        "/change-management/generate-mop",
        json={"summary": "Change request", "description": "", "change_type": change_type},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "description is required for non-Firewall change types"


def test_firewall_generation_still_requires_summary(api):
    response = TestClient(api.app).post(
        "/change-management/generate-mop",
        json={"summary": "   ", "change_type": "Firewall"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "summary is required"


@pytest.fixture
def recipient_pipeline(api, monkeypatch):
    response = {
        "mop": "Generated MOP",
        "implementer_notes": "",
        "confidence": {
            "score": 0, "cosine_score": 0, "label": "Low",
            "top_score": 0, "avg_score": 0, "section_diversity": 0,
            "reasons": [], "improvement_tips": [],
        },
        "structure": {"score": 0, "sections_found": 0, "sections_expected": 7},
        "validation": {"score": 0, "checks": {}},
        "top_retrieval_matches": [],
        "ai_review_checklist": [],
    }
    monkeypatch.setattr(api, "retrieve", Mock(return_value=[]))
    monkeypatch.setattr(api, "compute_confidence", Mock(return_value={}))
    monkeypatch.setattr(api, "generate_answer", Mock(return_value="Generated MOP"))
    monkeypatch.setattr(api, "generate_revised_answer", Mock(return_value="Revised MOP"))
    monkeypatch.setattr(api, "build_mop_response", Mock(return_value=api.MOPResponse.model_validate(response)))
    return api


@pytest.fixture
def recipient_payload():
    return {
        "summary": "Firewall change",
        "description": "Deny TCP 443.",
        "change_type": "Firewall",
        "poc": ["legacy@example.com"],
        "to": ["primary@example.com", "primary@example.com"],
        "cc": "copy@example.com; second@example.com",
        "bcc": ["blind@example.com"],
    }


def assert_recipient_prompt(query):
    assert "Point of Contact: legacy@example.com" in query
    assert "To: primary@example.com\nCc: copy@example.com; second@example.com\nBcc: blind@example.com" in query
    assert "Do not replace, combine, or populate them from Point of Contact" in query


@pytest.mark.parametrize("encoding", ["json", "form", "multipart"])
def test_remedy_generation_preserves_recipient_groups(recipient_pipeline, recipient_payload, encoding):
    api = recipient_pipeline
    if encoding == "json":
        kwargs = {"json": recipient_payload}
    else:
        data = {
            key: json.dumps(value) if isinstance(value, list) else value
            for key, value in recipient_payload.items()
        }
        kwargs = {"data": data}
        if encoding == "multipart":
            kwargs["files"] = {"to": (None, json.dumps(recipient_payload["to"]))}
            data.pop("to")
    response = TestClient(api.app).post("/change-management/generate-mop", **kwargs)

    assert response.status_code == 200, response.text
    assert_recipient_prompt(api.generate_answer.call_args.args[0])


def test_legacy_poc_requests_keep_original_query(api):
    request = api.MOPRequest(summary="Change", poc="legacy@example.com")
    assert api._recipient_groups(request) is None
    query = api.build_change_query(request.summary, "", api.normalize_poc_values(request.poc))
    assert "Point of Contact: legacy@example.com" in query
    assert "Communication Plan Recipients" not in query
    explicit_empty = api.MOPRequest(summary="Change", poc="legacy@example.com", to=[], cc=[], bcc=[])
    assert api._recipient_groups(explicit_empty) == {"to": [], "cc": [], "bcc": []}
    assert "To: None provided" in api._recipient_instructions(api._recipient_groups(explicit_empty))


@pytest.mark.parametrize("encoding", ["json", "form"])
def test_empty_recipients_do_not_fall_back_to_poc(recipient_pipeline, recipient_payload, encoding):
    api = recipient_pipeline
    payload = {**recipient_payload, "to": "", "cc": "", "bcc": ""}
    if encoding == "form":
        payload["poc"] = "legacy@example.com"
    response = TestClient(api.app).post(
        "/change-management/generate-mop",
        **{("json" if encoding == "json" else "data"): payload},
    )
    assert response.status_code == 200, response.text
    query = api.generate_answer.call_args.args[0]
    assert "To: None provided\nCc: None provided\nBcc: None provided" in query
    assert "Point of Contact: legacy@example.com" in query


def test_invalid_recipient_type_returns_validation_error(api):
    response = TestClient(api.app).post(
        "/change-management/generate-mop",
        json={"summary": "Change", "change_type": "Firewall", "to": {"email": "invalid@example.com"}},
    )
    assert response.status_code == 422


@pytest.fixture
def feedback_store(monkeypatch, tmp_path):
    path = Path(__file__).resolve().parents[1] / "src" / "feedback.py"
    spec = importlib.util.spec_from_file_location("src.feedback", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setitem(sys.modules, "src.feedback", module)
    for channel, prefix in (("remedy", "MOP"), ("ipcentre", "MOP_IPCENTRE")):
        monkeypatch.setenv(f"{prefix}_FEEDBACK_LOG", str(tmp_path / f"{channel}.jsonl"))
        monkeypatch.setenv(f"{prefix}_FEEDBACK_JSON", str(tmp_path / f"{channel}-log.json"))
        monkeypatch.setenv(f"{prefix}_FEEDBACK_SUBMIT_JSON", str(tmp_path / f"{channel}-submit.json"))
    return tmp_path


@pytest.mark.parametrize("channel", ["remedy", "ipcentre"])
@pytest.mark.parametrize("action", ["accept", "reject"])
def test_feedback_logs_preserve_all_groups(api, recipient_payload, feedback_store, channel, action):
    payload = {**recipient_payload, "current_mop": "Original MOP", "action": action, "feedback": "Reviewed"}
    prefix = "/change-management" + ("/ipcentre" if channel == "ipcentre" else "")
    response = TestClient(api.app).post(f"{prefix}/mop-feedback-log", json=payload)

    assert response.status_code == 200, response.text
    jsonl = json.loads((feedback_store / f"{channel}.jsonl").read_text().strip())
    stored = json.loads((feedback_store / f"{channel}-log.json").read_text())[0]
    for record in (jsonl, stored):
        assert record["poc"] == ["legacy@example.com"]
        assert record["to"] == ["primary@example.com"]
        assert record["cc"] == ["copy@example.com", "second@example.com"]
        assert record["bcc"] == ["blind@example.com"]


@pytest.mark.parametrize("channel", ["remedy", "ipcentre"])
def test_revisions_preserve_recipients_in_generation_and_storage(
    recipient_pipeline, recipient_payload, feedback_store, monkeypatch, channel,
):
    api = recipient_pipeline
    if channel == "ipcentre":
        monkeypatch.setattr(api, "_generate_ipcentre_content", Mock(return_value=({}, {"missing": []}, [])))
    payload = {
        **recipient_payload, "current_mop": "Original MOP", "action": "modify",
        "feedback": "Keep recipient roles.",
    }
    prefix = "/change-management" + ("/ipcentre" if channel == "ipcentre" else "")
    response = TestClient(api.app).post(f"{prefix}/mop-feedback", json=payload)

    assert response.status_code == 200, response.text
    if channel == "remedy":
        assert_recipient_prompt(api.generate_revised_answer.call_args.args[0])
    else:
        assert "To: primary@example.com\nCc: copy@example.com; second@example.com\nBcc: blind@example.com" in (
            api._generate_ipcentre_content.call_args.args[1]
        )
    stored = json.loads((feedback_store / f"{channel}-submit.json").read_text())[0]
    assert stored["to"] == ["primary@example.com"]
    assert stored["cc"] == ["copy@example.com", "second@example.com"]
    assert stored["bcc"] == ["blind@example.com"]
    assert stored["poc"] == ["legacy@example.com"]


@pytest.mark.parametrize("endpoint", ["generate-mop", "generate-mop-docx"])
def test_ipcentre_generation_and_docx_preserve_recipients(
    recipient_pipeline, recipient_payload, monkeypatch, endpoint,
):
    api = recipient_pipeline
    monkeypatch.setattr(api, "_generate_ipcentre_content", Mock(return_value=({}, {"missing": []}, [])))
    monkeypatch.setattr(api, "build_docx_from_mop_response", Mock(return_value=b"document"))
    response = TestClient(api.app).post(
        f"/change-management/ipcentre/{endpoint}", json=recipient_payload,
    )

    assert response.status_code == 200, response.text
    assert_recipient_prompt(api.build_mop_response.call_args.args[3])
    answer = api.build_mop_response.call_args.args[0]
    assert "## Communication Plan\nTo: primary@example.com\nCc: copy@example.com; second@example.com\nBcc: blind@example.com" in answer
    assert "Notify change requester / POC" not in answer


def test_ipcentre_docx_content_keeps_recipient_roles(api, recipient_payload):
    from io import BytesIO

    from docx import Document

    request = api.MOPRequest.model_validate(recipient_payload)
    answer = api._ipcentre_generated_to_markdown(
        request.summary, request.description, {}, {"missing": []},
        api.normalize_poc_values(request.poc), request.change_type,
        api._recipient_groups(request),
    )
    document = Document(BytesIO(api.build_docx_from_mop_response(answer, change_summary=request.summary)))
    content = "\n".join(paragraph.text for paragraph in document.paragraphs)
    assert "To: primary@example.com" in content
    assert "Cc: copy@example.com; second@example.com" in content
    assert "Bcc: blind@example.com" in content