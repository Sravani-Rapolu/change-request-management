import threading
import time
from unittest.mock import Mock

import pytest

from src import keyvault


@pytest.fixture(autouse=True)
def reset_keyvault_state(monkeypatch):
    monkeypatch.setattr(keyvault, "_kv_client", None)
    monkeypatch.setattr(keyvault, "_secret_cache", {})
    monkeypatch.setattr(keyvault, "_secret_fetch_locks", {})


def test_credential_and_client_created_once(monkeypatch):
    secret_client = Mock()
    secret_client.return_value.get_secret.return_value.value = "value"
    credential = Mock()
    monkeypatch.setattr(keyvault, "SecretClient", secret_client)
    monkeypatch.setattr(keyvault, "ChainedTokenCredential", credential)

    assert keyvault.get_secret("A") == "value"
    assert keyvault.get_secret("B") == "value"
    assert keyvault.get_secret("A") == "value"

    secret_client.assert_called_once()
    credential.assert_called_once()
    assert secret_client.return_value.get_secret.call_count == 2


def test_concurrent_cold_cache_fetches_secret_once(monkeypatch):
    client = Mock()

    def slow_get_secret(name):
        time.sleep(0.2)
        return Mock(value=f"{name}-value")

    client.get_secret.side_effect = slow_get_secret
    monkeypatch.setattr(keyvault, "_get_keyvault_client", lambda: client)

    results = []
    threads = [
        threading.Thread(target=lambda: results.append(keyvault.get_secret("TOKEN")))
        for _ in range(10)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert results == ["TOKEN-value"] * 10
    client.get_secret.assert_called_once_with("TOKEN")


def test_failed_fetch_is_not_cached(monkeypatch):
    client = Mock()
    client.get_secret.side_effect = [RuntimeError("vault unavailable"), Mock(value="ok")]
    monkeypatch.setattr(keyvault, "_get_keyvault_client", lambda: client)

    with pytest.raises(RuntimeError):
        keyvault.get_secret("TOKEN")
    assert keyvault.get_secret("TOKEN") == "ok"
    assert client.get_secret.call_count == 2


def test_default_credential_secret_precedes_plain_environment(monkeypatch):
    monkeypatch.setenv("AR_API_USERNAME_SECRET_NAME", "")
    monkeypatch.setenv("AR_API_USERNAME", "local-user")
    get_secret = Mock(return_value="vault-user")
    monkeypatch.setattr(keyvault, "get_secret", get_secret)
    assert keyvault.get_secret_or_env("AR_API_USERNAME_SECRET_NAME", "AR_API_USERNAME", "kv-ar-api-username") == "vault-user"
    get_secret.assert_called_once_with("kv-ar-api-username")


def test_explicit_credential_secret_overrides_default(monkeypatch):
    monkeypatch.setenv("AR_API_USERNAME_SECRET_NAME", "custom-username-secret")
    get_secret = Mock(return_value="vault-user")
    monkeypatch.setattr(keyvault, "get_secret", get_secret)
    keyvault.get_secret_or_env("AR_API_USERNAME_SECRET_NAME", "AR_API_USERNAME", "kv-ar-api-username")
    get_secret.assert_called_once_with("custom-username-secret")
