from src.llm import _resolve_endpoint, build_generation_prompt
from src.predict import Recommendation, SimilarCase


def test_build_generation_prompt_sanitizes_sensitive_content():
    prompt = build_generation_prompt(
        {
            "Short_Description": "",
            "Detailed_Description": "ClearedEvent2 Automation Output:https://huge.it.savvis.net/jobs2/detail/<US_BANK_NUMBER>",
            "Description": "",
            "Service_Type": "User Service Restoration",
            "Work_Log_Type": "13500",
        },
        [Recommendation("TicketingCMDB_Hosting", 0.91)],
        [
            SimilarCase(
                "TicketingCMDB_Hosting",
                0.88,
                "ClearedEvent2 Automation Output:https://huge.it.savvis.net/jobs2/detail/10050372",
                {"Work_Log_ID": "WLG1", "Assigned_Group": "TicketingCMDB_Hosting"},
            )
        ],
    )

    assert "https://huge.it.savvis.net" not in prompt
    assert "<US_BANK_NUMBER>" not in prompt
    assert "[URL]" in prompt
    assert "[REDACTED]" in prompt


def test_resolve_endpoint_uses_single_databricks_model_mapping(monkeypatch):
    monkeypatch.delenv("DATABRICKS_ENDPOINT_URL", raising=False)
    monkeypatch.delenv("LLM_MODEL", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    # Force the plain-env-var path; a configured secret name would otherwise
    # take priority and fetch the token from Key Vault instead.
    monkeypatch.delenv("DATABRICKS_TOKEN_SECRET_NAME", raising=False)
    monkeypatch.setenv("DATABRICKS_TOKEN", "test-token")
    monkeypatch.setenv(
        "DATABRICKS_MODEL_ENDPOINTS",
        '{"databricks-claude-sonnet-4-5":"https://example.databricks.net/serving-endpoints/databricks-claude-sonnet-4-5/invocations"}',
    )

    endpoint_url, token, is_databricks = _resolve_endpoint()

    assert endpoint_url == "https://example.databricks.net/serving-endpoints/databricks-claude-sonnet-4-5/invocations"
    assert token == "test-token"
    assert is_databricks is True


def test_generation_prompt_uses_returned_ipcenter_logs_for_resolution():
    prompt = build_generation_prompt(
        {"description": "host alert"},
        [Recommendation("Operations", 0.8)],
        [SimilarCase("Operations", 0.9, "host warning", {"log_entry": "Resolution summary: Reconnected the host to vCenter and verified recovery."})],
    )
    assert "resolution_details:" in prompt
    assert "Reconnected the host to vCenter" in prompt
