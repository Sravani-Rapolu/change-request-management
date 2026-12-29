"""
Configuration file for Trunk Dashboard backend.
All sensitive settings, file paths, and tunables are sourced from .env.
"""

import os
from threading import Lock

from azure.identity import DefaultAzureCredential
from azure.keyvault.secrets import SecretClient
from dotenv import load_dotenv

load_dotenv()

APP_ENV = os.getenv("APP_ENV", "development").strip().lower()

if APP_ENV in ("prod", "production"):
	from .config_prod import AZURE_KEY_VAULT_URL, AZURE_MANAGED_IDENTITY_CLIENT_ID, DATABRICKS_HOST
elif APP_ENV == "nonprod":
	from .config_nonprod import AZURE_KEY_VAULT_URL, AZURE_MANAGED_IDENTITY_CLIENT_ID, DATABRICKS_HOST
elif APP_ENV == "development":
	from .config_development import AZURE_KEY_VAULT_URL, AZURE_MANAGED_IDENTITY_CLIENT_ID, DATABRICKS_HOST
else:
	raise ValueError(f"Unsupported APP_ENV for Network Planning: {APP_ENV!r}")


# One credential + one Key Vault client are created when the process starts and
# reused for every request. Constructing these objects does not perform any
# network I/O (tokens are fetched lazily on first get_secret call), so importing
# this module stays fast and never blocks container startup.
credential = DefaultAzureCredential(
	managed_identity_client_id=AZURE_MANAGED_IDENTITY_CLIENT_ID,
)
keyvault_client = SecretClient(
	vault_url=AZURE_KEY_VAULT_URL,
	credential=credential,
)


def get_secret(secret_name):
	return keyvault_client.get_secret(secret_name).value



def _get_int(name, default):
	try:
		return int(os.getenv(name, str(default)))
	except (TypeError, ValueError):
		return default


def _get_float(name, default):
	try:
		return float(os.getenv(name, str(default)))
	except (TypeError, ValueError):
		return default


def _get_csv(name, default_csv):
	raw = os.getenv(name, default_csv)
	return [part.strip() for part in raw.split(',') if part.strip()]


# Database connection
NETWORK = os.getenv("NETWORK", "CTL FGD")
DB_DSN = os.getenv("DB_DSN", "SWATStrategicPlanning")
DB_SERVER = os.getenv("DB_SERVER", "awuse2sqlnwp1.ctl.intranet,7114")
DB_NAME = os.getenv("DB_NAME", "SWATStrategicPlanning")
OUR_DB_PATH = os.getenv("OUR_DB_PATH", "trunk_dashboard.db")
DB_USER_SECRET_NAME = os.getenv(
	"DB_USER_SECRET_NAME",
	"KV-DLHEO-DATABASEACCOUNT-ID",
)
DB_PASSWORD_SECRET_NAME = os.getenv(
	"DB_PASSWORD_SECRET_NAME",
	"KV-DLHEO-DATABASEACCOUNT-PASSWORD",
)

# API/CORS settings
API_HOST = os.getenv("API_HOST", "0.0.0.0")
API_PORT = _get_int("API_PORT", 8000)
CORS_ORIGINS = _get_csv("CORS_ORIGINS", "*")

# Window settings
DAYS_WINDOW = _get_int("DAYS_WINDOW", 14)       # days for master + daily strip queries
TREND_DAYS = _get_int("TREND_DAYS", 120)        # days for trend history query
SLOPE_WINDOW = _get_int("SLOPE_WINDOW", 30)     # days to compute recent slope

# Decision thresholds
DEFAULT_THRESHOLD = _get_float("DEFAULT_THRESHOLD", 0.85)      # fallback when GoalUtilization is NULL
INGRESS_FLOOR = _get_int("INGRESS_FLOOR", 100)                 # IngressMOU below this = egress-only = NO_ACTION
INGRESS_AUGMENT_MIN = _get_int("INGRESS_AUGMENT_MIN", 500)     # IngressMOU must exceed this for AUGMENT
OVERFLOW_MIN = _get_int("OVERFLOW_MIN", 200)                   # Overflow must exceed this for AUGMENT
EGRESS_RATIO = _get_int("EGRESS_RATIO", 10)                    # EgressMOU >= 10x IngressMOU = egress-dominant
T1_SIZE = _get_int("T1_SIZE", 24)                              # DS0s per T1 - augments always in multiples of 24

# Alert thresholds
STALE_NOTE_DAYS = _get_int("STALE_NOTE_DAYS", 30)              # note older than this triggers STALE_NOTE alert
SLOPE_ALERT = _get_float("SLOPE_ALERT", 0.002)                 # +0.2%/day slope triggers THRESHOLD_APPROACHING
LOOP_CALLS_MIN = _get_int("LOOP_CALLS_MIN", 50000)             # calls above this
LOOP_MOU_MAX = _get_int("LOOP_MOU_MAX", 500)                   # with MOU below this = suspect loop

# Overflow spike detection
OVFL_SPIKE_RATIO = _get_float("OVFL_SPIKE_RATIO", 3)           # recent 30d overflow > 3x prior 30d = spike
OVFL_SPIKE_MIN = _get_int("OVFL_SPIKE_MIN", 10000)             # minimum overflow to flag as spike

# Databricks AI settings
DATABRICKS_TOKEN_SECRET_NAME = os.getenv(
	"DATABRICKS_TOKEN_SECRET_NAME",
	"NETWORK-PLANNING-DATABRICKS-TOKEN",
)

# The Databricks token is fetched from Key Vault lazily (on first use) and then
# cached, so module import never performs a blocking Key Vault call. A failed
# lookup is not cached, allowing a later request to retry.
_databricks_token = None
_databricks_token_lock = Lock()


def get_databricks_token():
	global _databricks_token
	if _databricks_token is None:
		with _databricks_token_lock:
			if _databricks_token is None:
				try:
					_databricks_token = get_secret(DATABRICKS_TOKEN_SECRET_NAME) or ""
				except Exception:
					return ""
	return _databricks_token


DATABRICKS_LLM_MODEL = "databricks-claude-sonnet-4-5"
DATABRICKS_EMBED_MODEL = "all-MiniLM-L6-v2"
DATABRICKS_TIMEOUT_SEC = 25
DATABRICKS_TEMPERATURE = 0.2
DATABRICKS_MAX_TOKENS = 220
