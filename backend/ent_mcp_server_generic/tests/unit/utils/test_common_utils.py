"""Unit tests for src/utils/common_utils.py.

Azure Key Vault, the Azure credential chain, and the SSL context builder are all
mocked, so nothing touches Azure or the network. Covers secret retrieval error
mapping, the cached SSLContext builder (including PEM normalization), and the
pre-configured async HTTP client factory. ``setup_logging`` is infrastructure
wiring and is intentionally left uncovered.
"""
from unittest.mock import MagicMock

import httpx
import pytest
from azure.core.exceptions import AzureError

from src.utils import common_utils as cu

pytestmark = pytest.mark.unit


@pytest.fixture(autouse=True)
def reset_ssl_cache():
    """Ensure the module-level SSLContext cache is clean for each test."""
    cu._shared_ssl_context = None
    yield
    cu._shared_ssl_context = None


@pytest.fixture(autouse=True)
def reset_kv_client_cache():
    """Ensure the module-level SecretClient cache is clean for each test."""
    cu._kv_client = None
    cu._kv_client_vault_url = None
    yield
    cu._kv_client = None
    cu._kv_client_vault_url = None


class TestGetAzureCredential:
    def test_builds_chained_credential(self, monkeypatch):
        chained = MagicMock(name="ChainedTokenCredential")
        monkeypatch.setattr(cu, "ManagedIdentityCredential", MagicMock())
        monkeypatch.setattr(cu, "AzureDeveloperCliCredential", MagicMock())
        monkeypatch.setattr(cu, "AzureCliCredential", MagicMock())
        monkeypatch.setattr(
            cu, "ChainedTokenCredential", MagicMock(return_value=chained)
        )

        assert cu.get_azure_credential() is chained


class TestGetKeyvaultSecretValue:
    def test_missing_url_raises_valueerror_without_client(self, monkeypatch):
        def fail(*_a, **_k):
            raise AssertionError("SecretClient should not be constructed")

        monkeypatch.setattr(cu, "SecretClient", fail)
        monkeypatch.setattr(cu, "get_azure_credential", fail)

        with pytest.raises(ValueError):
            cu.get_keyvault_secretvalue("", "SOME_SECRET")

    def test_happy_path_returns_secret_value(self, monkeypatch):
        secret = MagicMock()
        secret.value = "s3cr3t"
        client = MagicMock()
        client.get_secret.return_value = secret

        monkeypatch.setattr(cu, "get_azure_credential", lambda: MagicMock())
        monkeypatch.setattr(
            cu, "SecretClient", MagicMock(return_value=client)
        )

        result = cu.get_keyvault_secretvalue("https://kv", "MY_SECRET")

        assert result == "s3cr3t"
        client.get_secret.assert_called_once_with("MY_SECRET")

    def test_azure_error_mapped_to_connectionerror(self, monkeypatch):
        client = MagicMock()
        client.get_secret.side_effect = AzureError("no access")

        monkeypatch.setattr(cu, "get_azure_credential", lambda: MagicMock())
        monkeypatch.setattr(
            cu, "SecretClient", MagicMock(return_value=client)
        )

        with pytest.raises(ConnectionError):
            cu.get_keyvault_secretvalue("https://kv", "MY_SECRET")

    def test_unexpected_error_mapped_to_valueerror(self, monkeypatch):
        client = MagicMock()
        client.get_secret.side_effect = RuntimeError("boom")

        monkeypatch.setattr(cu, "get_azure_credential", lambda: MagicMock())
        monkeypatch.setattr(
            cu, "SecretClient", MagicMock(return_value=client)
        )

        with pytest.raises(ValueError):
            cu.get_keyvault_secretvalue("https://kv", "MY_SECRET")


class TestGetSslContext:
    # PEM stored in Key Vault with spaces instead of newlines between lines.
    SPACED_PEM = "-----BEGIN CERTIFICATE----- MIIDljABCDEF GHIJKL -----END CERTIFICATE-----"

    def test_builds_and_normalizes_pem(self, monkeypatch):
        monkeypatch.setattr(
            cu, "get_keyvault_secretvalue", lambda url, name: self.SPACED_PEM
        )
        fake_ctx = MagicMock()
        create = MagicMock(return_value=fake_ctx)
        monkeypatch.setattr(cu.ssl, "create_default_context", create)

        ctx = cu.get_ssl_context()

        assert ctx is fake_ctx
        # The PEM passed via cadata must have restored header/footer markers.
        cadata = create.call_args.kwargs["cadata"]
        assert "-----BEGIN CERTIFICATE-----" in cadata
        assert "-----END CERTIFICATE-----" in cadata
        fake_ctx.load_default_certs.assert_called_once()

    def test_result_is_cached(self, monkeypatch):
        calls = []

        def fake_kv(url, name):
            calls.append(name)
            return self.SPACED_PEM

        monkeypatch.setattr(cu, "get_keyvault_secretvalue", fake_kv)
        monkeypatch.setattr(
            cu.ssl, "create_default_context", MagicMock(return_value=MagicMock())
        )

        first = cu.get_ssl_context()
        second = cu.get_ssl_context()

        assert first is second
        # Key Vault fetched only once thanks to the cache.
        assert len(calls) == 1

    def test_refresh_forces_rebuild(self, monkeypatch):
        calls = []

        def fake_kv(url, name):
            calls.append(name)
            return self.SPACED_PEM

        monkeypatch.setattr(cu, "get_keyvault_secretvalue", fake_kv)
        monkeypatch.setattr(
            cu.ssl, "create_default_context", MagicMock(return_value=MagicMock())
        )

        cu.get_ssl_context()
        cu.get_ssl_context(refresh=True)

        assert len(calls) == 2

    def test_invalid_pem_raises_valueerror(self, monkeypatch):
        monkeypatch.setattr(
            cu, "get_keyvault_secretvalue", lambda url, name: "not-a-certificate"
        )
        monkeypatch.setattr(
            cu.ssl, "create_default_context", MagicMock()
        )

        with pytest.raises(ValueError):
            cu.get_ssl_context()


class TestGetAsyncHttpClient:
    def test_returns_configured_async_client(self, monkeypatch):
        sentinel_ctx = MagicMock()
        monkeypatch.setattr(cu, "get_ssl_context", lambda: sentinel_ctx)

        client = cu.get_async_http_client(timeout=15)

        assert isinstance(client, httpx.AsyncClient)
