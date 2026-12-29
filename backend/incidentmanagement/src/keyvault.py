"""Azure Key Vault secret retrieval for incidentmanagement.

Mirrors the credential/caching pattern used in changemanagement/legacy_engine/mop_api.py
and networkplanning/src/utils/db.py so all modules authenticate the same way
(ManagedIdentity in Azure, CLI credentials for local development).
"""

import logging
import os
import threading
from typing import Dict, Optional

from azure.identity import (
    AzureCliCredential,
    AzureDeveloperCliCredential,
    ChainedTokenCredential,
    ManagedIdentityCredential,
)
from azure.keyvault.secrets import SecretClient

logger = logging.getLogger(__name__)

_kv_client: Optional[SecretClient] = None
_kv_client_lock = threading.Lock()
_secret_cache: Dict[str, str] = {}
_secret_cache_lock = threading.Lock()
# Per-secret locks so a concurrent burst on a cold cache triggers only one Key Vault call.
_secret_fetch_locks: Dict[str, threading.Lock] = {}


def _get_keyvault_client() -> SecretClient:
    from . import config

    global _kv_client
    if _kv_client is not None:
        return _kv_client
    with _kv_client_lock:
        if _kv_client is None:
            credentials = []
            if config.AZURE_MANAGED_IDENTITY_CLIENT_ID:
                credentials.append(
                    ManagedIdentityCredential(client_id=config.AZURE_MANAGED_IDENTITY_CLIENT_ID)
                )
            else:
                credentials.append(ManagedIdentityCredential())

            if os.getenv("APP_ENV", "development").strip().lower() not in {
                "prod",
                "production",
                "nonprod",
            }:
                credentials.extend([AzureCliCredential(), AzureDeveloperCliCredential()])

            credential = ChainedTokenCredential(*credentials)
            _kv_client = SecretClient(vault_url=config.AZURE_KEY_VAULT_URL, credential=credential)
        return _kv_client


def get_secret(secret_name: str) -> str:
    """Fetch (and cache) a secret's value from Azure Key Vault."""
    if not secret_name:
        return ""
    with _secret_cache_lock:
        if secret_name in _secret_cache:
            return _secret_cache[secret_name]
        fetch_lock = _secret_fetch_locks.setdefault(secret_name, threading.Lock())

    with fetch_lock:
        with _secret_cache_lock:
            if secret_name in _secret_cache:
                return _secret_cache[secret_name]
        logger.info("incidentmanagement: fetching secret from Key Vault")
        client = _get_keyvault_client()
        value = client.get_secret(secret_name).value or ""
        logger.info("incidentmanagement: secret retrieved from Key Vault")
        with _secret_cache_lock:
            _secret_cache[secret_name] = value
        return value


def get_secret_or_env(secret_name_env: str, plain_env: str, default_secret_name: str = "") -> str:
    """Resolve a credential value, preferring Azure Key Vault when configured.

    If the env var named by ``secret_name_env`` (e.g. DATABRICKS_TOKEN_SECRET_NAME) is
    set, the value is fetched from Key Vault under that secret name. Otherwise falls
    back to reading ``plain_env`` directly (for local development via .env).
    """
    secret_name = os.getenv(secret_name_env, "").strip() or default_secret_name
    if not secret_name:
        return os.getenv(plain_env, "").strip()

    try:
        value = get_secret(secret_name)
    except Exception as exc:
        raise ValueError(
            f"Unable to retrieve secret '{secret_name}' (from {secret_name_env}) "
            f"from Azure Key Vault: {exc}"
        ) from exc
    if not value:
        raise ValueError(f"Key Vault secret '{secret_name}' is empty.")
    return value
