"""Unit tests for src/utils/credentials.py.

Key Vault access is fully mocked by patching ``get_keyvault_secretvalue`` in the
module namespace, so nothing touches Azure. Covers the credential cache, refresh
paths, the flag-driven ``get_credential`` (env var vs Key Vault), and eviction.
"""
import pytest

from src.utils import credentials as creds

pytestmark = pytest.mark.unit


@pytest.fixture(autouse=True)
def reset_caches():
    """Clear module-level caches before and after every test."""
    creds._cached_username = None
    creds._cached_password = None
    creds._secret_cache.clear()
    yield
    creds._cached_username = None
    creds._cached_password = None
    creds._secret_cache.clear()


class TestGetServiceCredentials:
    async def test_happy_path_returns_and_caches(self, monkeypatch):
        calls = []

        def fake_kv(url, name):
            calls.append(name)
            return "svc-pass" if "PWD" in name else "svc-user"

        monkeypatch.setattr(creds, "get_keyvault_secretvalue", fake_kv)

        username, password = await creds.get_service_credentials()

        assert (username, password) == ("svc-user", "svc-pass")
        assert len(calls) == 2

        # Second call is served from cache — no additional Key Vault fetches.
        await creds.get_service_credentials()
        assert len(calls) == 2

    async def test_refresh_forces_refetch(self, monkeypatch):
        calls = []

        def fake_kv(url, name):
            calls.append(name)
            return "p" if "PWD" in name else "u"

        monkeypatch.setattr(creds, "get_keyvault_secretvalue", fake_kv)

        await creds.get_service_credentials()
        assert len(calls) == 2

        await creds.refresh_service_credentials()
        # Refresh bypasses cache, so both secrets are fetched again.
        assert len(calls) == 4

    async def test_empty_secret_raises_runtimeerror(self, monkeypatch):
        monkeypatch.setattr(
            creds,
            "get_keyvault_secretvalue",
            lambda url, name: "" if "PWD" in name else "user",
        )

        with pytest.raises(RuntimeError):
            await creds.get_service_credentials()


class TestGetCredentialEnvVar:
    def test_reads_env_var_when_flag_disabled(self, monkeypatch):
        monkeypatch.setattr(creds, "GET_PASSWORDS_FROM_KEYVAULT", False)
        monkeypatch.setenv("MY_SECRET", "from-env")

        # Key Vault must never be consulted in env-var mode.
        def fail(*_a, **_k):
            raise AssertionError("Key Vault should not be called")

        monkeypatch.setattr(creds, "get_keyvault_secretvalue", fail)

        assert creds.get_credential("MY_SECRET") == "from-env"

    def test_missing_env_var_returns_none(self, monkeypatch):
        monkeypatch.setattr(creds, "GET_PASSWORDS_FROM_KEYVAULT", False)
        monkeypatch.delenv("ABSENT_SECRET", raising=False)

        assert creds.get_credential("ABSENT_SECRET") is None


class TestGetCredentialKeyVault:
    def test_cache_miss_then_hit(self, monkeypatch):
        monkeypatch.setattr(creds, "GET_PASSWORDS_FROM_KEYVAULT", True)
        calls = []

        def fake_kv(url, name):
            calls.append(name)
            return "kv-value"

        monkeypatch.setattr(creds, "get_keyvault_secretvalue", fake_kv)

        assert creds.get_credential("SECRET_A") == "kv-value"
        assert creds.get_credential("SECRET_A") == "kv-value"
        # Fetched once, second read served from cache.
        assert calls == ["SECRET_A"]

    def test_falsy_value_is_not_cached(self, monkeypatch):
        monkeypatch.setattr(creds, "GET_PASSWORDS_FROM_KEYVAULT", True)
        calls = []

        def fake_kv(url, name):
            calls.append(name)
            return None

        monkeypatch.setattr(creds, "get_keyvault_secretvalue", fake_kv)

        assert creds.get_credential("SECRET_B") is None
        assert creds.get_credential("SECRET_B") is None
        # None is never cached, so it is fetched every time.
        assert calls == ["SECRET_B", "SECRET_B"]


class TestRefreshCredential:
    def test_refresh_evicts_and_refetches(self, monkeypatch):
        monkeypatch.setattr(creds, "GET_PASSWORDS_FROM_KEYVAULT", True)
        values = iter(["v1", "v2"])
        monkeypatch.setattr(
            creds, "get_keyvault_secretvalue", lambda url, name: next(values)
        )

        assert creds.get_credential("SECRET_C") == "v1"
        # Cached, so still v1.
        assert creds.get_credential("SECRET_C") == "v1"

        assert creds.refresh_credential("SECRET_C") == "v2"

    def test_refresh_all_clears_entire_cache(self, monkeypatch):
        monkeypatch.setattr(creds, "GET_PASSWORDS_FROM_KEYVAULT", True)
        monkeypatch.setattr(
            creds, "get_keyvault_secretvalue", lambda url, name: "x"
        )

        creds.get_credential("SECRET_D")
        assert "SECRET_D" in creds._secret_cache

        creds.refresh_all_credentials()
        assert creds._secret_cache == {}
