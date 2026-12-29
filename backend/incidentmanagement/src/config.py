"""
Incident Management Configuration Module

This module loads environment-specific configuration for the Incident Management service.
Configuration is sourced from:
  - Development: .env file + environment variables
  - Nonprod: Azure Key Vault (secure cloud storage)
  - Production: Azure Key Vault (secure cloud storage)

The APP_ENV environment variable determines which configuration to load.
"""

import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
INCIDENT_MANAGEMENT_DIR = Path(__file__).resolve().parents[1]

# Load local settings only during development. Deployment settings come from
# the process environment, and existing shell values take precedence locally.
APP_ENV = os.getenv("APP_ENV", "development").strip().lower()

if APP_ENV in ("prod", "production"):
    from .config_prod import (
        AZURE_KEY_VAULT_URL,
        AZURE_MANAGED_IDENTITY_CLIENT_ID,
        DATABRICKS_HOST,
        DATABRICKS_TOKEN_SECRET_NAME,
        LLM_API_KEY_SECRET_NAME,
        AR_API_BASE_URL,
        AR_API_SERVER,
        AR_API_FORM,
        AR_API_TIMEOUT_SEC,
        AR_API_VERIFY_SSL,
        AR_API_USERNAME_SECRET_NAME,
        AR_API_PASSWORD_SECRET_NAME,
        AR_API_CA_CERT_SECRET_NAME,
        USE_DATABRICKS_VECTOR_SEARCH,
        DATABRICKS_VS_ENDPOINT_NAME,
        DATABRICKS_VS_INDEX_NAME,
        DATABRICKS_VS_TEXT_COLUMN,
        DATABRICKS_VS_WORKFLOW_COLUMN,
        DATABRICKS_VS_COLUMNS,
        IPCENTER_DATABRICKS_VS_INDEX_NAME,
        IPCENTER_DATABRICKS_VS_TEXT_COLUMN,
        IPCENTER_DATABRICKS_VS_WORKFLOW_COLUMN,
        IPCENTER_DATABRICKS_VS_COLUMNS,
        DEBUG,
        LOG_LEVEL,
        REQUIRE_KEY_VAULT,
    )
elif APP_ENV == "nonprod":
    from .config_nonprod import (
        AZURE_KEY_VAULT_URL,
        AZURE_MANAGED_IDENTITY_CLIENT_ID,
        DATABRICKS_HOST,
        DATABRICKS_TOKEN_SECRET_NAME,
        LLM_API_KEY_SECRET_NAME,
        AR_API_BASE_URL,
        AR_API_SERVER,
        AR_API_FORM,
        AR_API_TIMEOUT_SEC,
        AR_API_VERIFY_SSL,
        AR_API_USERNAME_SECRET_NAME,
        AR_API_PASSWORD_SECRET_NAME,
        AR_API_CA_CERT_SECRET_NAME,
        AR_WORKLOG_API_BASE_URL,
        AR_WORKLOG_USERNAME_SECRET_NAME,
        AR_WORKLOG_PASSWORD_SECRET_NAME,
        AR_WORKLOG_TIMEOUT_SEC,
        USE_DATABRICKS_VECTOR_SEARCH,
        DATABRICKS_VS_ENDPOINT_NAME,
        DATABRICKS_VS_INDEX_NAME,
        DATABRICKS_VS_TEXT_COLUMN,
        DATABRICKS_VS_WORKFLOW_COLUMN,
        DATABRICKS_VS_COLUMNS,
        IPCENTER_DATABRICKS_VS_INDEX_NAME,
        IPCENTER_DATABRICKS_VS_TEXT_COLUMN,
        IPCENTER_DATABRICKS_VS_WORKFLOW_COLUMN,
        IPCENTER_DATABRICKS_VS_COLUMNS,
        DEBUG,
        LOG_LEVEL,
        REQUIRE_KEY_VAULT,
    )
elif APP_ENV == "development":
    from .config_development import (
        AZURE_KEY_VAULT_URL,
        AZURE_MANAGED_IDENTITY_CLIENT_ID,
        DATABRICKS_HOST,
        DATABRICKS_TOKEN_SECRET_NAME,
        LLM_API_KEY_SECRET_NAME,
        AR_API_BASE_URL,
        AR_API_SERVER,
        AR_API_FORM,
        AR_API_TIMEOUT_SEC,
        AR_API_VERIFY_SSL,
        AR_API_USERNAME_SECRET_NAME,
        AR_API_PASSWORD_SECRET_NAME,
        AR_API_CA_CERT_SECRET_NAME,
        AR_WORKLOG_API_BASE_URL,
        AR_WORKLOG_USERNAME_SECRET_NAME,
        AR_WORKLOG_PASSWORD_SECRET_NAME,
        AR_WORKLOG_TIMEOUT_SEC,
        USE_DATABRICKS_VECTOR_SEARCH,
        DATABRICKS_VS_ENDPOINT_NAME,
        DATABRICKS_VS_INDEX_NAME,
        DATABRICKS_VS_TEXT_COLUMN,
        DATABRICKS_VS_WORKFLOW_COLUMN,
        DATABRICKS_VS_COLUMNS,
        IPCENTER_DATABRICKS_VS_INDEX_NAME,
        IPCENTER_DATABRICKS_VS_TEXT_COLUMN,
        IPCENTER_DATABRICKS_VS_WORKFLOW_COLUMN,
        IPCENTER_DATABRICKS_VS_COLUMNS,
        DEBUG,
        LOG_LEVEL,
    )
    REQUIRE_KEY_VAULT = False  # Not required in development
else:
    raise ValueError(f"Unsupported APP_ENV for Incident Management: {APP_ENV!r}")

# Common paths (same for all environments)
MODELS_DIR = ROOT_DIR / "models"
DATA_DIR = ROOT_DIR / "data"
DEFAULT_MODEL_PATH = MODELS_DIR / "workflow_model.joblib"
IPCENTER_MODEL_PATH = Path(os.getenv("IPCENTER_MODEL_PATH", str(MODELS_DIR / "workflow_model_ipcenter.joblib")))

# Local FAISS / TF-IDF / sentence-transformers similarity search. Disabled by default:
# similar-case retrieval and source classification run on Databricks Vector Search, so
# no embedding model is loaded and no in-process index search runs on the request path.
# Set LOCAL_VECTOR_SEARCH_ENABLED=true only for local development without Databricks.
# Hard-disabled (env var ignored) in nonprod/prod: these share a 1Gi container with the
# MCP hub and other apps, so an in-process transformer model must never be reachable there.
if APP_ENV in {"nonprod", "prod", "production"}:
    LOCAL_VECTOR_SEARCH_ENABLED = False
else:
    LOCAL_VECTOR_SEARCH_ENABLED = os.getenv("LOCAL_VECTOR_SEARCH_ENABLED", "false").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }

# databricks-vectorsearch/databricks-ai-search issues raw requests.Session calls with NO timeout
# kwarg anywhere, so a stalled/unreachable Databricks endpoint hangs the calling thread forever.
# vector_search.py bounds every blocking call with these (operational tuning knobs, not secrets —
# not read from Key Vault). SETUP covers client construction + index lookup (first call per
# process also pays a one-time ~30s+ import of the databricks SDK/mlflow/pandas); QUERY covers the
# per-request similarity_search call, which should normally return in low single-digit seconds.
DATABRICKS_VS_SETUP_TIMEOUT_SEC = float(os.getenv("DATABRICKS_VS_SETUP_TIMEOUT_SEC", "60"))
DATABRICKS_VS_QUERY_TIMEOUT_SEC = float(os.getenv("DATABRICKS_VS_QUERY_TIMEOUT_SEC", "20"))

# Query/corpus embeddings (classify_source.py text-similarity, predict.py's FAISS fallback)
# are computed by calling this Databricks Foundation Model API serving endpoint instead of
# loading a transformer model in-process — same endpoint already used to build the embeddings
# for the Delta Sync Vector Search indexes (see each index's "Embedding Model" panel in Unity
# Catalog), so query/corpus vectors stay in the same embedding space. Requires DATABRICKS_HOST
# + a token (DATABRICKS_TOKEN_SECRET_NAME/DATABRICKS_TOKEN, same as vector_search.py) to be
# configured; when DATABRICKS_HOST is unset (e.g. pure offline dev), compute_embeddings() falls
# back to the local sentence-transformers copy below, gated by LOCAL_VECTOR_SEARCH_ENABLED.
DATABRICKS_EMBEDDING_ENDPOINT_NAME = os.getenv("DATABRICKS_EMBEDDING_ENDPOINT_NAME", "databricks-gte-large-en")
DATABRICKS_EMBEDDING_TIMEOUT_SEC = float(os.getenv("DATABRICKS_EMBEDDING_TIMEOUT_SEC", "20"))

# Local sentence-transformers copy already vendored under changemanagement/,
# reused here so embedding generation doesn't need network access to huggingface.co.
# Override with EMBED_MODEL_DIR to point at a different local copy.
EMBED_MODEL_DIR = Path(
    os.getenv("EMBED_MODEL_DIR", str(ROOT_DIR / "changemanagement" / "models" / "all-MiniLM-L6-v2"))
)


def _load_admin_settings_from_keyvault(get_secret_fn=None) -> dict[str, object]:
    if get_secret_fn is None:
        from .keyvault import get_secret as get_secret_fn

    secret_names = {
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

    raw_settings: dict[str, str] = {}
    for setting_name, secret_name in secret_names.items():
        try:
            value = get_secret_fn(secret_name)
        except Exception as exc:
            raise RuntimeError(
                f"Required configuration secret '{secret_name}' could not be loaded."
            ) from exc
        if not isinstance(value, str) or not value.strip():
            raise RuntimeError(f"Required configuration secret '{secret_name}' is empty.")
        raw_settings[setting_name] = value.strip()

    try:
        timeout = float(raw_settings["AR_API_TIMEOUT_SEC"])
    except ValueError as exc:
        raise RuntimeError("Key Vault setting 'KV-AR-API-TIMEOUT-SEC' must be numeric.") from exc
    if timeout <= 0:
        raise RuntimeError("Key Vault setting 'KV-AR-API-TIMEOUT-SEC' must be greater than zero.")

    def parse_bool(setting_name: str) -> bool:
        value = raw_settings[setting_name].lower()
        if value in {"1", "true", "yes"}:
            return True
        if value in {"0", "false", "no"}:
            return False
        secret_name = secret_names[setting_name]
        raise RuntimeError(f"Key Vault setting '{secret_name}' must be a boolean.")

    columns = [
        column.strip()
        for column in raw_settings["DATABRICKS_VS_COLUMNS"].split(",")
        if column.strip()
    ]
    if not columns:
        raise RuntimeError("Key Vault setting 'KV-DATABRICKS-VS-COLUMNS' must contain at least one column.")

    return {
        **raw_settings,
        "AR_API_TIMEOUT_SEC": timeout,
        "AR_API_VERIFY_SSL": parse_bool("AR_API_VERIFY_SSL"),
        "USE_DATABRICKS_VECTOR_SEARCH": parse_bool("USE_DATABRICKS_VECTOR_SEARCH"),
        "DATABRICKS_VS_COLUMNS": columns,
    }


if APP_ENV in {"nonprod", "prod", "production"}:
    globals().update(_load_admin_settings_from_keyvault())
