from typing import Dict, Tuple, Optional
import os
import threading
import logging

from src.config.config import (
    AZURE_KEY_VAULT_URL,
    GET_PASSWORDS_FROM_KEYVAULT,
    SERVICE_ACCOUNT_USER_SECRET_NAME,
    SERVICE_ACCOUNT_PWD_SECRET_NAME,
)
from src.utils.common_utils import get_keyvault_secretvalue

logger = logging.getLogger(__name__)

# --- Generic credential cache (keyed by KV secret name) -------------------
_secret_cache: Dict[str, str] = {}

_cached_username: Optional[str] = None
_cached_password: Optional[str] = None
_cache_lock = threading.RLock()

async def get_service_credentials(refresh: bool = False) -> Tuple[str, str]:
    """
    Retrieve service account credentials from Azure Key Vault in a thread-safe way.

    Args:
        refresh: If True, forces a fresh fetch from Key Vault (ignores cache).

    Returns:
        A tuple of (username, password).

    Raises:
        RuntimeError: If either secret cannot be retrieved or is empty.
    """
    global _cached_username, _cached_password

    with _cache_lock:
        if refresh or _cached_username is None or _cached_password is None:
            logger.debug("Fetching service credentials from Key Vault (refresh=%s)", refresh)
            username = get_keyvault_secretvalue(AZURE_KEY_VAULT_URL, SERVICE_ACCOUNT_USER_SECRET_NAME)
            password = get_keyvault_secretvalue(AZURE_KEY_VAULT_URL, SERVICE_ACCOUNT_PWD_SECRET_NAME)

            if not username or not password:
                logger.error("Failed to retrieve service credentials from Key Vault.")
                raise RuntimeError("Unable to retrieve service account credentials from Key Vault.")

            _cached_username = username
            _cached_password = password

    return _cached_username, _cached_password

async def refresh_service_credentials() -> Tuple[str, str]:
    """Force refresh and return new credentials."""
    return await get_service_credentials(refresh=True)


# ---------------------------------------------------------------------------
# Generic flag-based credential fetching with cache
# ---------------------------------------------------------------------------

def get_credential(name: str) -> Optional[str]:
    """Return a credential value by *name*, from Key Vault or an env var.

    The single *name* parameter serves as **both** the Azure Key Vault secret
    name (when ``GET_PASSWORDS_FROM_KEYVAULT`` is True) **and** the environment
    variable name (when the flag is False).  Results from Key Vault are cached
    in-memory for the lifetime of the process.

    Args:
        name: Credential identifier — used as the KV secret name *or* as the
            environment variable name, depending on the flag.

    Returns:
        The credential string, or ``None`` if it could not be resolved.
    """
    if not GET_PASSWORDS_FROM_KEYVAULT:
        logger.debug("get_credential: using env var")
        return os.environ.get(name)

    with _cache_lock:
        if name in _secret_cache:
            logger.debug("get_credential: cache HIT")
            return _secret_cache[name]

        logger.info("get_credential: cache MISS — fetching from Key Vault")
        value = get_keyvault_secretvalue(AZURE_KEY_VAULT_URL, name)
        if value:
            _secret_cache[name] = value
        return value


def refresh_credential(name: str) -> Optional[str]:
    """Evict *name* from cache and re-fetch from Key Vault."""
    with _cache_lock:
        _secret_cache.pop(name, None)
    return get_credential(name)


def refresh_all_credentials() -> None:
    """Clear the entire credential cache."""
    with _cache_lock:
        _secret_cache.clear()
    logger.info("All cached credentials cleared.")