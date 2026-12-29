import logging
import traceback
import ssl
import threading
import httpx
from azure.identity import ManagedIdentityCredential, AzureDeveloperCliCredential, AzureCliCredential, ChainedTokenCredential, get_bearer_token_provider
from azure.core.exceptions import AzureError
from azure.keyvault.secrets import SecretClient

# --- OpenTelemetry Imports ---
from azure.monitor.opentelemetry import configure_azure_monitor
from opentelemetry.instrumentation.requests import RequestsInstrumentor
from src.config.config import AZURE_KEY_VAULT_URL, AZURE_MANAGED_IDENTITY_CLIENT_ID, APPINSIGHTS_CONNECTION_STRING_SECRET_NAME, CORP_CA_CERT_SECRET_NAME

# This gets a logger named 'utils.common_utils'
logger = logging.getLogger(__name__)

def get_azure_credential():
    """
    Get Azure credential chain for authentication.
    Uses ManagedIdentityCredential (for production) and AzureDeveloperCliCredential (for development).
    
    Returns:
        ChainedTokenCredential: Credential chain for Azure authentication
    """
    return ChainedTokenCredential(
        ManagedIdentityCredential(client_id=AZURE_MANAGED_IDENTITY_CLIENT_ID),
        AzureDeveloperCliCredential(),
        AzureCliCredential()
    )

_kv_client_lock = threading.Lock()
_kv_client: SecretClient | None = None
_kv_client_vault_url: str | None = None


def _get_keyvault_client(key_vault_url: str) -> SecretClient:
    """Build (and cache) a single SecretClient/credential for the process lifetime.

    Creating a new credential + SecretClient on every call forces a fresh IMDS/AAD
    token negotiation each time; under concurrent request load this can throttle or
    time out and surface as 503s. Reuse the same client for every secret lookup instead.
    """
    global _kv_client, _kv_client_vault_url
    with _kv_client_lock:
        if _kv_client is None or _kv_client_vault_url != key_vault_url:
            credential = get_azure_credential()
            _kv_client = SecretClient(vault_url=key_vault_url, credential=credential)
            _kv_client_vault_url = key_vault_url
        return _kv_client


def get_keyvault_secretvalue(key_vault_url, secret_name) -> str:
    """
    Securely retrieves a secret from Azure Key Vault.
    Retrieve the value for the given secret_name from Azure Key Vault.
    Requires respective AZURE_KEY_VAULT_URL, AZURE_SECRET_NAME  variable to be set in config.

    Returns:
        str: The value of the secret.
    """
   
    if not key_vault_url:
        logger.error("Azure Key Vault URL is not configured. Cannot retrieve secrets.")
        raise ValueError("AZURE_KEY_VAULT_URL variable not set.")
    logger.info(f"Attempting to retrieve secret from Key Vault")
    
    client = _get_keyvault_client(key_vault_url)
    try:
        secret = client.get_secret(secret_name)  
        logger.info(f"Successfully retrieved secret.")    
        return secret.value
    except AzureError as e:
        logger.error(
            "Azure SDK error while retrieving secret. Check permissions and configuration.",
            exc_info=True
        )
        raise ConnectionError(f"Failed to retrieve secret due to an Azure error.")
    except Exception as e:
        logger.error(
            "An unexpected error occurred while retrieving secret",
            exc_info=True
        )
        raise ValueError(f"Failed to retrieve secret from Azure Key Vault: {e}")


# ---------------------------------------------------------------------------
# Centralized HTTP client with certificate loaded from Key Vault
# ---------------------------------------------------------------------------

_http_client_lock = threading.Lock()
_shared_ssl_context: ssl.SSLContext | None = None


def get_ssl_context(refresh: bool = False) -> ssl.SSLContext:
    """Build (and cache) an SSLContext using a PEM certificate stored in Key Vault.

    The secret name is read from ``CORP_CA_CERT_SECRET_NAME`` in the active
    environment config (``config_development.py`` / ``config_prod.py``).  The PEM value
    is fetched **once** from Key Vault and reused for the lifetime of the process.
    Pass ``refresh=True`` to force a fresh fetch (e.g., after cert rotation).

    Args:
        refresh: If True, ignores the cached context and rebuilds it.

    Returns:
        An ``ssl.SSLContext`` with the Key Vault certificate loaded.
    """
    global _shared_ssl_context

    with _http_client_lock:
        if _shared_ssl_context is not None and not refresh:
            logger.debug("get_ssl_context: returning cached SSLContext")
            return _shared_ssl_context

        logger.debug("get_ssl_context: fetching PEM cert from Key Vault")
        pem_value = get_keyvault_secretvalue(AZURE_KEY_VAULT_URL, CORP_CA_CERT_SECRET_NAME)

        # Normalize the PEM string from Key Vault.
        # The secret is stored with spaces instead of newlines between PEM lines,
        # e.g. "-----BEGIN CERTIFICATE----- MIIDlj..." instead of proper line breaks.
        # Step 1: handle literal "\n" escape sequences and Windows "\r\n"
        pem_value = pem_value.replace("\\n", "\n").replace("\r\n", "\n")
        # Step 2: replace spaces with newlines (PEM lines are space-separated in the secret)
        pem_value = pem_value.replace(" ", "\n")
        # Step 3: restore PEM header/footer markers broken by the space→newline replacement
        pem_value = pem_value.replace("-----BEGIN\nCERTIFICATE-----", "-----BEGIN CERTIFICATE-----")
        pem_value = pem_value.replace("-----END\nCERTIFICATE-----", "-----END CERTIFICATE-----")
        pem_value = pem_value.strip()

        if "-----BEGIN CERTIFICATE-----" not in pem_value:
            raise ValueError(
                f"Secret '{CORP_CA_CERT_SECRET_NAME}' does not appear to contain a valid PEM certificate. "
                f"First 80 chars: {pem_value[:80]!r}"
            )

        # Pass the normalized PEM string directly via cadata — no temp file required.
        # NOTE: supplying cadata prevents create_default_context from loading the
        # system trust store, so internal hosts (e.g. orion.corp.global.level3.com)
        # whose issuer is not in this single PEM would fail with
        # "unable to get local issuer certificate". Explicitly load the OS default
        # CAs so both the Key Vault corp CA and the system trust store are trusted.
        ctx = ssl.create_default_context(cadata=pem_value)
        try:
            ctx.load_default_certs()
        except Exception as e:  # non-fatal: fall back to Key Vault CA only
            logger.warning("get_ssl_context: failed to load system default certs: %s", e)
        logger.debug("get_ssl_context: SSLContext built successfully")

        _shared_ssl_context = ctx
        return _shared_ssl_context


def get_async_http_client(timeout: int = 30) -> httpx.AsyncClient:
    """Return a pre-configured ``httpx.AsyncClient`` that trusts the corporate CA cert.

    Example usage in an async tool::

        from src.utils.common_utils import get_async_http_client

        client = get_async_http_client()
        response = await client.get("https://internal-api.example.com/endpoint")

    Args:
        timeout: Default request timeout in seconds.

    Returns:
        A configured ``httpx.AsyncClient`` instance.
    """
    ssl_ctx = get_ssl_context()
    return httpx.AsyncClient(verify=ssl_ctx, timeout=timeout)


def setup_logging():
    """
    Configures OpenTelemetry for Azure Monitor and standard Python logging.
    This function should be called once at application startup.
    
    """  
    # 1. Configure standard Python logging
    root_logger = logging.getLogger()
    root_logger.setLevel(logging.INFO)

    if root_logger.hasHandlers():
        root_logger.handlers.clear()

    class MCPServerLogFilter(logging.Filter):
        """
        Prepends '[MCP SERVER]' plus per-request context (user_id, thread_id, message_id).
        """
        def filter(self, record):
            try:
                from src.utils.log_context import get_user_id, get_thread_id, get_message_id
                
                user_id = get_user_id() or "anonymous"
                thread_id = get_thread_id() or "N/A"
                message_id = get_message_id() or "N/A"
                
                record.user_id = user_id
                record.thread_id = thread_id
                record.message_id = message_id
                
                record.msg = f"[MCP SERVER] {record.getMessage()}"
                record.args = None
            except Exception:
                record.user_id = "anonymous"
                record.thread_id = "N/A"
                record.message_id = "N/A"
            return True

    # Formatter without the prefix (prefix is injected into the record itself so exporters capture it)
    formatter = logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s')

    # Add standard handlers (console, file)
    console_handler = logging.StreamHandler()
    console_handler.setFormatter(formatter)
    console_handler.addFilter(MCPServerLogFilter())
    root_logger.addHandler(console_handler)

    # Also add the filter globally so any other handlers (including those added by instrumentation) get the prefix
    root_logger.addFilter(MCPServerLogFilter())

    # Set level for noisy third-party libraries
    logging.getLogger('azure').setLevel(logging.WARNING)
    logging.getLogger("azure.core.pipeline.policies.http_logging_policy").setLevel(logging.WARNING)
    
    logger.info("Basic logging configured.") 
    
    # 2. Configure OpenTelemetry with Azure Monitor
    try:
        connection_string = get_keyvault_secretvalue(
            AZURE_KEY_VAULT_URL,
            APPINSIGHTS_CONNECTION_STRING_SECRET_NAME
        )
        configure_azure_monitor(connection_string=connection_string)
        logger.info("Azure Monitor OpenTelemetry configured successfully.")
    except (ValueError, ConnectionError) as e:
        logger.warning(f"Could not configure Azure Monitor: {e}. Telemetry will not be sent to Azure.")
        # Fallback: add file handler for logging
        file_handler = logging.FileHandler('app_fallback.log', mode="a", encoding="utf-8")
        formatter = logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s')
        file_handler.setFormatter(formatter)
        root_logger = logging.getLogger()
        root_logger.addHandler(file_handler)
        logger.info("Fallback to file logging: app_fallback.log")
    except Exception as e:
        logger.error(f"An unexpected error occurred during Azure Monitor configuration: {traceback.format_exc()}")
        # Fallback: add file handler for logging
        file_handler = logging.FileHandler('app_fallback.log', mode="a", encoding="utf-8")
        formatter = logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s')
        file_handler.setFormatter(formatter)
        root_logger = logging.getLogger()
        root_logger.addHandler(file_handler)
        logger.info("Fallback to file logging: app_fallback.log")
    
    RequestsInstrumentor().instrument()
    logger.info("Requests library has been instrumented for tracing.")