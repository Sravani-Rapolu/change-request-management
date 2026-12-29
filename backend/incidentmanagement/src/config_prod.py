"""
Production Environment Configuration
=====================================

This file contains configuration for production deployment.
Uses Azure Key Vault for all sensitive configuration.

Load method: From Azure Key Vault (mandatory for all secrets)
Secrets: All stored in Key Vault (secure)
Databricks: Enabled via Key Vault
Key Vault: Required and accessed

Environment: prod/production
Vault: azukvmcpeprod01 (or your production vault)
Managed Identity: (production managed identity)
"""

import os

# Azure Key Vault - Production vault
AZURE_KEY_VAULT_URL = os.getenv(
    "AZURE_KEY_VAULT_URL",
    "https://azukvmcpeprod01.vault.azure.net/",  # Update to your prod vault
)
AZURE_MANAGED_IDENTITY_CLIENT_ID = os.getenv(
    "AZURE_MANAGED_IDENTITY_CLIENT_ID",
    "your-production-managed-identity-here",  # Update to your production managed identity
)

# Databricks configuration (will be loaded from Key Vault)
# These are the secret names to fetch from Key Vault
DATABRICKS_HOST = os.getenv("DATABRICKS_HOST", "")
DATABRICKS_TOKEN_SECRET_NAME = "DATABRICKS-TOKEN"  # Secret name in Key Vault
LLM_API_KEY_SECRET_NAME = "LLM-API-KEY"  # Secret name in Key Vault

# AR System (Remedy) incident lookup API (will be loaded from Key Vault)
AR_API_BASE_URL = os.getenv("AR_API_BASE_URL", "")
AR_API_SERVER = os.getenv("AR_API_SERVER", "")
AR_API_FORM = os.getenv("AR_API_FORM", "")
AR_API_TIMEOUT_SEC = float(os.getenv("AR_API_TIMEOUT_SEC", "30"))
AR_API_VERIFY_SSL = os.getenv("AR_API_VERIFY_SSL", "true").strip().lower() not in {"0", "false", "no"}
AR_API_USERNAME_SECRET_NAME = "kv-ar-api-username"  # Secret name in Key Vault
AR_API_PASSWORD_SECRET_NAME = "kv-ar-api-password"  # Secret name in Key Vault
# PEM-encoded internal/self-signed CA cert to trust for the AR API host (added to, not
# replacing, the system's default trusted CAs). Must be created in Key Vault before use.
AR_API_CA_CERT_SECRET_NAME = os.getenv("AR_API_CA_CERT_SECRET_NAME", "mcp-ca-cert")

# Databricks Vector Search configuration (will be loaded from Key Vault)
USE_DATABRICKS_VECTOR_SEARCH = os.getenv("USE_DATABRICKS_VECTOR_SEARCH", "false").strip().lower() in {
    "1",
    "true",
    "yes",
}
DATABRICKS_VS_ENDPOINT_NAME = os.getenv("DATABRICKS_VS_ENDPOINT_NAME", "")
DATABRICKS_VS_INDEX_NAME = os.getenv("DATABRICKS_VS_INDEX_NAME", "")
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

IPCENTER_DATABRICKS_VS_INDEX_NAME = os.getenv("IPCENTER_DATABRICKS_VS_INDEX_NAME", "")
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

# Production mode flags
DEBUG = False
LOG_LEVEL = "WARNING"  # More restrictive logging in production
REQUIRE_KEY_VAULT = True  # Key Vault is mandatory in production

# Key Vault secret names (will be fetched by _load_admin_settings_from_keyvault())
KEY_VAULT_SECRET_NAMES = {
    "AR_API_BASE_URL": "KV-AR-API-BASE-URL",
    "AR_API_SERVER": "KV-AR-API-SERVER",
    "AR_API_FORM": "KV-AR-API-FORM",
    "AR_API_TIMEOUT_SEC": "KV-AR-API-TIMEOUT-SEC",
    "AR_API_VERIFY_SSL": "KV-AR-API-VERIFY-SSL",
    "USE_DATABRICKS_VECTOR_SEARCH": "KV-USE-DATABRICKS-VECTOR-SEARCH",
    "DATABRICKS_VS_ENDPOINT_NAME": "KV-DATABRICKS-VS-ENDPOINT-NAME",
    "DATABRICKS_VS_INDEX_NAME": "KV-DATABRICKS-VS-INDEX-NAME",
    "DATABRICKS_VS_TEXT_COLUMN": "KV-DATABRICKS-VS-TEXT-COLUMN",
    "DATABRICKS_VS_WORKFLOW_COLUMN": "KV-DATABRICKS-VS-WORKFLOW-COLUMN",
    "DATABRICKS_VS_COLUMNS": "KV-DATABRICKS-VS-COLUMNS",
    "IPCENTER_DATABRICKS_VS_INDEX_NAME": "KV-IPCENTER-DATABRICKS-VS-INDEX-NAME",
}
