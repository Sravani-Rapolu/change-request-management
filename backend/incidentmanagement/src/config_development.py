"""
Development Environment Configuration
=========================================

This file contains configuration for local development.
Uses .env file for all settings.

Load method: From .env file + environment variables
Secrets: None in code (the Databricks token is read from Key Vault by secret name)
Databricks: Enabled by default with dev defaults; override via .env / environment variables
Key Vault: Not accessed
"""

import os
from pathlib import Path
from dotenv import load_dotenv

# Ensure .env is loaded
INCIDENT_MANAGEMENT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(INCIDENT_MANAGEMENT_DIR / ".env", override=False)

# Azure Key Vault (not used in development, but defined for consistency)
AZURE_KEY_VAULT_URL = os.getenv(
    "AZURE_KEY_VAULT_URL",
    "https://azukvmcpeononprod01.vault.azure.net/",
)
AZURE_MANAGED_IDENTITY_CLIENT_ID = os.getenv(
    "AZURE_MANAGED_IDENTITY_CLIENT_ID",
    "9fabbf82-2c96-4e3e-8b63-d399928bb2a1",
)

# Databricks configuration (from .env file)
DATABRICKS_HOST = os.getenv("DATABRICKS_HOST", "https://adb-1462901406681772.12.azuredatabricks.net")
DATABRICKS_TOKEN_SECRET_NAME = os.getenv("DATABRICKS_TOKEN_SECRET_NAME", "kv-incident-databricks-token")
LLM_API_KEY_SECRET_NAME = os.getenv("LLM_API_KEY_SECRET_NAME", "")

# AR System (Remedy) incident lookup API (from .env file)
AR_API_BASE_URL = os.getenv("AR_API_BASE_URL", "https://itsmwebqa.savvis.net")
AR_API_SERVER = os.getenv("AR_API_SERVER", "dl1itsmappqa01")
AR_API_FORM = os.getenv("AR_API_FORM", "HPD:IncidentInterface")
AR_API_TIMEOUT_SEC = float(os.getenv("AR_API_TIMEOUT_SEC", "30"))
AR_API_VERIFY_SSL = os.getenv("AR_API_VERIFY_SSL", "true").strip().lower() not in {"0", "false", "no"}
AR_API_USERNAME_SECRET_NAME = os.getenv("AR_API_USERNAME_SECRET_NAME", "kv-ar-api-username")
AR_API_PASSWORD_SECRET_NAME = os.getenv("AR_API_PASSWORD_SECRET_NAME", "kv-ar-api-password")
# Key Vault secret holding the PEM-encoded internal/self-signed CA cert to trust for the AR
# API host, in addition to the system's default trusted CAs. Empty by default (verification
# falls back to plain AR_API_VERIFY_SSL); set AR_API_CA_CERT_FILE instead for local testing
# against a PEM file on disk.
AR_API_CA_CERT_SECRET_NAME = os.getenv("AR_API_CA_CERT_SECRET_NAME", "mcp-ca-cert")

# AR System (Remedy) WorkLog creation API (QA environment) — separate host from the
# incident-lookup API above: JWT bearer auth obtained via /api/jwt/login, then used to POST
# to /api/arsys/v1/entry/HPD:WorkLog. QA-only; not configured for config_prod.py. There is no
# dedicated worklog service account, so this reuses the AR_API Key Vault credentials by default.
AR_WORKLOG_API_BASE_URL = os.getenv("AR_WORKLOG_API_BASE_URL", "https://dl1itsmappqa03.savvis.ad.savvis.net:8443")
AR_WORKLOG_USERNAME_SECRET_NAME = os.getenv("AR_WORKLOG_USERNAME_SECRET_NAME", "kv-ar-api-username")
AR_WORKLOG_PASSWORD_SECRET_NAME = os.getenv("AR_WORKLOG_PASSWORD_SECRET_NAME", "kv-ar-api-password")
AR_WORKLOG_TIMEOUT_SEC = float(os.getenv("AR_WORKLOG_TIMEOUT_SEC", "30"))
USE_DATABRICKS_VECTOR_SEARCH = os.getenv("USE_DATABRICKS_VECTOR_SEARCH", "true").strip().lower() in {
    "1",
    "true",
    "yes",
}
DATABRICKS_VS_ENDPOINT_NAME = os.getenv("DATABRICKS_VS_ENDPOINT_NAME", "im_remedy_rag")
DATABRICKS_VS_INDEX_NAME = os.getenv(
    "DATABRICKS_VS_INDEX_NAME",
    "dev_asl_dlh_eo.incident_management_remedy.incident_search_index",
)
DATABRICKS_VS_TEXT_COLUMN = os.getenv("DATABRICKS_VS_TEXT_COLUMN", "search_text")
DATABRICKS_VS_WORKFLOW_COLUMN = os.getenv("DATABRICKS_VS_WORKFLOW_COLUMN", "assigned_group")
DATABRICKS_VS_COLUMNS = [
    c.strip()
    for c in os.getenv(
        "DATABRICKS_VS_COLUMNS",
        "incident_number,search_text,assigned_group,ci,company",
    ).split(",")
    if c.strip()
]

IPCENTER_DATABRICKS_VS_INDEX_NAME = os.getenv(
    "IPCENTER_DATABRICKS_VS_INDEX_NAME",
    "dev_asl_dlh_eo.incident_management_remedy.incident_search_ipcenter_index",
)
IPCENTER_DATABRICKS_VS_TEXT_COLUMN = os.getenv("IPCENTER_DATABRICKS_VS_TEXT_COLUMN", "search_text")
IPCENTER_DATABRICKS_VS_WORKFLOW_COLUMN = os.getenv("IPCENTER_DATABRICKS_VS_WORKFLOW_COLUMN", "assigned_group")
IPCENTER_DATABRICKS_VS_COLUMNS = [
    column.strip()
    for column in os.getenv(
        "IPCENTER_DATABRICKS_VS_COLUMNS",
        "record_id,source_system,incident_number,ipradar_id,search_text,description,log_entry,assigned_group,priority,company,updated_at",
    ).split(",")
    if column.strip()
]

# Development mode flags
DEBUG = True
LOG_LEVEL = "DEBUG"
