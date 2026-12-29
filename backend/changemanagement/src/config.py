"""Configuration and constants for MOP RAG Pipeline."""

import os
import re
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = BASE_DIR / "models"
OUTPUT_DIR = BASE_DIR / "outputs"
LOCAL_EMBED_MODEL_DIR = MODELS_DIR / "all-MiniLM-L6-v2"

DATA_DIR.mkdir(exist_ok=True)
MODELS_DIR.mkdir(exist_ok=True)
OUTPUT_DIR.mkdir(exist_ok=True)

RAW_CSV = Path(os.getenv("MOP_RAW_CSV", str(DATA_DIR / "10000mops.csv")))
CHUNKS_CSV = DATA_DIR / "mop_chunks_final.csv"
RAG_CSV = DATA_DIR / "final_mop_rag_ready.csv"
EMBEDDINGS_CACHE = MODELS_DIR / "embeddings.pkl"
FAISS_INDEX_PATH = MODELS_DIR / "mop_faiss.index"
METADATA_PATH = MODELS_DIR / "metadata.pkl"
OUTPUT_MD = OUTPUT_DIR / "generated_mop_output.md"

APP_ENV = os.getenv("APP_ENV", "development").strip().lower()

if APP_ENV in ("prod", "production"):
    from .config_prod import (
        AZURE_KEY_VAULT_URL,
        AZURE_MANAGED_IDENTITY_CLIENT_ID,
        DATABRICKS_HOST,
        DATABRICKS_TOKEN_SECRET_NAME,
        REMEDY_VECTOR_SEARCH_ENDPOINT,
        REMEDY_VECTOR_SEARCH_INDEX,
        IPCENTRE_VECTOR_SEARCH_ENDPOINT,
        IPCENTRE_VECTOR_SEARCH_INDEX,
    )
elif APP_ENV == "nonprod":
    from .config_nonprod import (
        AZURE_KEY_VAULT_URL,
        AZURE_MANAGED_IDENTITY_CLIENT_ID,
        DATABRICKS_HOST,
        DATABRICKS_TOKEN_SECRET_NAME,
        REMEDY_VECTOR_SEARCH_ENDPOINT,
        REMEDY_VECTOR_SEARCH_INDEX,
        IPCENTRE_VECTOR_SEARCH_ENDPOINT,
        IPCENTRE_VECTOR_SEARCH_INDEX,
    )
elif APP_ENV == "development":
    from .config_development import (
        AZURE_KEY_VAULT_URL,
        AZURE_MANAGED_IDENTITY_CLIENT_ID,
        DATABRICKS_HOST,
        DATABRICKS_TOKEN_SECRET_NAME,
        REMEDY_VECTOR_SEARCH_ENDPOINT,
        REMEDY_VECTOR_SEARCH_INDEX,
        IPCENTRE_VECTOR_SEARCH_ENDPOINT,
        IPCENTRE_VECTOR_SEARCH_INDEX,
    )
else:
    raise ValueError(f"Unsupported APP_ENV for Change Management: {APP_ENV!r}")


def _change_setting(name: str, default: str) -> str:
    return os.getenv(f"CHANGE_MANAGEMENT_{name}", "").strip() or default


DATABRICKS_HOST = _change_setting("DATABRICKS_HOST", DATABRICKS_HOST)
AZURE_KEY_VAULT_URL = _change_setting("AZURE_KEY_VAULT_URL", AZURE_KEY_VAULT_URL)
AZURE_MANAGED_IDENTITY_CLIENT_ID = _change_setting(
    "AZURE_MANAGED_IDENTITY_CLIENT_ID", AZURE_MANAGED_IDENTITY_CLIENT_ID
)
DATABRICKS_TOKEN_SECRET_NAME = _change_setting(
    "DATABRICKS_TOKEN_SECRET_NAME", DATABRICKS_TOKEN_SECRET_NAME
)
REMEDY_VECTOR_SEARCH_ENDPOINT = _change_setting(
    "REMEDY_VECTOR_SEARCH_ENDPOINT", REMEDY_VECTOR_SEARCH_ENDPOINT
)
REMEDY_VECTOR_SEARCH_INDEX = _change_setting(
    "REMEDY_VECTOR_SEARCH_INDEX", REMEDY_VECTOR_SEARCH_INDEX
)
IPCENTRE_VECTOR_SEARCH_ENDPOINT = _change_setting(
    "IPCENTRE_VECTOR_SEARCH_ENDPOINT", IPCENTRE_VECTOR_SEARCH_ENDPOINT
)
IPCENTRE_VECTOR_SEARCH_INDEX = _change_setting(
    "IPCENTRE_VECTOR_SEARCH_INDEX", IPCENTRE_VECTOR_SEARCH_INDEX
)
EMBED_MODEL_NAME = str(LOCAL_EMBED_MODEL_DIR)
DATABRICKS_TOKEN = _change_setting("DATABRICKS_TOKEN", "")
DEFAULT_DATABRICKS_ENDPOINT_URL = (
    f"{DATABRICKS_HOST.rstrip('/')}/serving-endpoints/"
    "databricks-claude-sonnet-4-5/invocations"
)


def _parse_endpoint_url(endpoint_url: str) -> tuple[str, str | None]:
    match = re.match(r"^(https://[^/]+)/(?:api/2\.0/)?serving-endpoints/([^/]+)/invocations/?$", endpoint_url.strip())
    if not match:
        return endpoint_url.rstrip("/"), None
    return match.group(1), match.group(2)


_configured_endpoint_url = _change_setting("DATABRICKS_ENDPOINT_URL", DEFAULT_DATABRICKS_ENDPOINT_URL)
_parsed_host, _parsed_model = _parse_endpoint_url(_configured_endpoint_url)

DATABRICKS_BASE_URL = _change_setting(
    "DATABRICKS_BASE_URL",
    f"{_parsed_host}/serving-endpoints",
)
LLM_MODEL = _change_setting("LLM_MODEL", _parsed_model or "databricks-claude-sonnet-4-5")

TOP_K = 6
MAX_CONTEXT_CHARS = 10000

SECTION_PATTERNS = {
    "device": r"(device[s]?:?|devices\s*=+|device name|device details)",
    "prechecks": r"(pre[-\s]?checks?|step\s*zero)",
    "execution": r"(execution\s*steps?|method\s*of\s*procedure)",
    "validation": r"(validation)",
    "rollback": r"(rollback|back[-\s]?out|contingency)",
    "communication": r"(communication|notifications?)",
}

NOISE_PHRASES = [
    "can be taken from",
    "added to the change notes",
    "added to previous",
    "added in the previous",
    "added to crq",
    "attached in the previous",
    "attached in the runbook",
    "attached in previous",
    "refer to runbook",
    "updated in the runbook",
    "updated in the crq",
    "updated in crq",
    "updated in the change",
    "updated in the previous",
]

CHUNK_SETTINGS = {
    "execution": (200, 50),
    "prechecks": (300, 50),
    "default": (150, 30),
}

MAX_TOKENS_PER_CHUNK = 300
