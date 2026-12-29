import pytest

from src import config


SECRET_VALUES = {
    "KV-AR-API-BASE-URL": "https://itsmwebqa.savvis.net",
    "KV-AR-API-SERVER": "dl1itsmappqa01",
    "KV-AR-API-FORM": "HPD:IncidentInterface",
    "KV-AR-API-TIMEOUT-SEC": "30",
    "KV-AR-API-VERIFY-SSL": "true",
    "KV-USE-DATABRICKS-VECTOR-SEARCH": "true",
    "KV-DATABRICKS-VS-ENDPOINT-NAME": "im_remedy_rag",
    "KV-DATABRICKS-VS-INDEX-NAME": "dev_asl_dlh_eo.incident_management_remedy.incident_search_index",
    "KV-DATABRICKS-VS-TEXT-COLUMN": "search_text",
    "KV-DATABRICKS-VS-WORKFLOW-COLUMN": "assigned_group",
    "KV-DATABRICKS-VS-COLUMNS": "incident_number,search_text,assigned_group,ci,company",
    "KV-IPCENTER-DATABRICKS-VS-INDEX-NAME": "dev_asl_dlh_eo.incident_management_remedy.incident_search_ipcenter_index",
}


def test_keyvault_admin_settings_are_mapped_and_parsed():
    requested_secrets = []

    def get_secret(secret_name):
        requested_secrets.append(secret_name)
        return SECRET_VALUES[secret_name]

    settings = config._load_admin_settings_from_keyvault(get_secret)

    assert requested_secrets == list(SECRET_VALUES)
    assert settings == {
        "AR_API_BASE_URL": "https://itsmwebqa.savvis.net",
        "AR_API_SERVER": "dl1itsmappqa01",
        "AR_API_FORM": "HPD:IncidentInterface",
        "AR_API_TIMEOUT_SEC": 30.0,
        "AR_API_VERIFY_SSL": True,
        "USE_DATABRICKS_VECTOR_SEARCH": True,
        "DATABRICKS_VS_ENDPOINT_NAME": "im_remedy_rag",
        "DATABRICKS_VS_INDEX_NAME": "dev_asl_dlh_eo.incident_management_remedy.incident_search_index",
        "DATABRICKS_VS_TEXT_COLUMN": "search_text",
        "DATABRICKS_VS_WORKFLOW_COLUMN": "assigned_group",
        "DATABRICKS_VS_COLUMNS": [
            "incident_number",
            "search_text",
            "assigned_group",
            "ci",
            "company",
        ],
        "IPCENTER_DATABRICKS_VS_INDEX_NAME": "dev_asl_dlh_eo.incident_management_remedy.incident_search_ipcenter_index",
    }


def test_keyvault_admin_settings_fail_when_required_secret_is_empty():
    def get_secret(secret_name):
        return "" if secret_name == "KV-AR-API-BASE-URL" else SECRET_VALUES[secret_name]

    with pytest.raises(RuntimeError, match="KV-AR-API-BASE-URL.*empty"):
        config._load_admin_settings_from_keyvault(get_secret)