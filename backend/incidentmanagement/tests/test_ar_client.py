import datetime
import ssl

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

from src import ar_client


@pytest.fixture(autouse=True)
def reset_ssl_context_cache(monkeypatch):
    monkeypatch.setattr(ar_client, "_ssl_context", None)
    monkeypatch.setattr(ar_client, "_ssl_context_built", False)


def _self_signed_cert_pem() -> str:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "test-ca")])
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=1))
        .not_valid_after(datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=1))
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .sign(key, hashes.SHA256())
    )
    return cert.public_bytes(serialization.Encoding.PEM).decode("utf-8")


def test_get_ca_cert_pem_prefers_key_vault_secret(monkeypatch):
    monkeypatch.setenv("AR_API_CA_CERT_SECRET_NAME", "kv-some-ca-secret")
    monkeypatch.setattr(ar_client.config, "AR_API_CA_CERT_SECRET_NAME", "kv-default-secret")
    monkeypatch.setattr(ar_client.keyvault, "get_secret", lambda name: f"pem-for-{name}")

    assert ar_client._get_ca_cert_pem() == "pem-for-kv-some-ca-secret"


def test_get_ca_cert_pem_falls_back_to_config_default(monkeypatch):
    monkeypatch.delenv("AR_API_CA_CERT_SECRET_NAME", raising=False)
    monkeypatch.setattr(ar_client.config, "AR_API_CA_CERT_SECRET_NAME", "kv-default-secret")
    monkeypatch.setattr(ar_client.keyvault, "get_secret", lambda name: f"pem-for-{name}")

    assert ar_client._get_ca_cert_pem() == "pem-for-kv-default-secret"


def test_get_ca_cert_pem_falls_back_to_local_file(monkeypatch, tmp_path):
    monkeypatch.delenv("AR_API_CA_CERT_SECRET_NAME", raising=False)
    monkeypatch.setattr(ar_client.config, "AR_API_CA_CERT_SECRET_NAME", "")
    cert_file = tmp_path / "ca.pem"
    cert_file.write_text("pem-from-file")
    monkeypatch.setenv("AR_API_CA_CERT_FILE", str(cert_file))

    assert ar_client._get_ca_cert_pem() == "pem-from-file"


def test_get_ca_cert_pem_returns_none_when_unconfigured(monkeypatch):
    monkeypatch.delenv("AR_API_CA_CERT_SECRET_NAME", raising=False)
    monkeypatch.delenv("AR_API_CA_CERT_FILE", raising=False)
    monkeypatch.setattr(ar_client.config, "AR_API_CA_CERT_SECRET_NAME", "")

    assert ar_client._get_ca_cert_pem() is None


def test_build_ssl_context_returns_none_when_no_pem_configured(monkeypatch):
    monkeypatch.setattr(ar_client, "_get_ca_cert_pem", lambda: None)

    assert ar_client._build_ssl_context() is None


def test_build_ssl_context_trusts_valid_ca_pem(monkeypatch):
    monkeypatch.setattr(ar_client, "_get_ca_cert_pem", _self_signed_cert_pem)

    context = ar_client._build_ssl_context()

    assert isinstance(context, ssl.SSLContext)


def test_build_ssl_context_falls_back_to_none_on_invalid_pem(monkeypatch):
    monkeypatch.setattr(ar_client, "_get_ca_cert_pem", lambda: "not a real certificate")

    assert ar_client._build_ssl_context() is None


def test_build_ssl_context_falls_back_to_none_when_pem_lookup_fails(monkeypatch):
    def _boom():
        raise RuntimeError("key vault unavailable")

    monkeypatch.setattr(ar_client, "_get_ca_cert_pem", _boom)

    assert ar_client._build_ssl_context() is None


def test_get_ssl_context_builds_once_and_caches(monkeypatch):
    calls = []

    def _fake_build():
        calls.append(1)
        return "built-context"

    monkeypatch.setattr(ar_client, "_build_ssl_context", _fake_build)

    assert ar_client._get_ssl_context() == "built-context"
    assert ar_client._get_ssl_context() == "built-context"
    assert len(calls) == 1


class _FakeResponse:
    def __init__(self, text="", json_body=None, status_code=200, headers=None, content=b""):
        self.text = text
        self._json_body = json_body
        self.status_code = status_code
        self.headers = headers or {}
        self.content = content

    def raise_for_status(self):
        pass

    def json(self):
        if self._json_body is None:
            raise ValueError("no json body")
        return self._json_body


def test_get_worklog_jwt_token_strips_quotes_and_whitespace(monkeypatch):
    monkeypatch.setattr(ar_client.config, "AR_WORKLOG_API_BASE_URL", "https://worklog-qa.example.com")
    monkeypatch.setattr(ar_client, "_get_worklog_credentials", lambda: ("gco-india", "secret"))
    monkeypatch.setattr(ar_client, "_get_ssl_context", lambda: None)
    captured = {}

    def _fake_post(url, data=None, timeout=None, verify=None):
        captured["url"] = url
        captured["data"] = data
        return _FakeResponse(text='" abc.def.ghi "\n')

    monkeypatch.setattr(ar_client.httpx, "post", _fake_post)

    token = ar_client._get_worklog_jwt_token()

    assert token == "abc.def.ghi"
    assert captured["url"] == "https://worklog-qa.example.com/api/jwt/login"
    assert captured["data"] == {"username": "gco-india", "password": "secret"}


def test_get_worklog_jwt_token_raises_when_base_url_unconfigured(monkeypatch):
    monkeypatch.setattr(ar_client.config, "AR_WORKLOG_API_BASE_URL", "", raising=False)

    with pytest.raises(ValueError, match="AR_WORKLOG_API_BASE_URL"):
        ar_client._get_worklog_jwt_token()


def test_create_work_log_sends_bearer_token_and_payload(monkeypatch):
    monkeypatch.setattr(ar_client.config, "AR_WORKLOG_API_BASE_URL", "https://worklog-qa.example.com")
    monkeypatch.setattr(ar_client, "_get_worklog_jwt_token", lambda: "tok123")
    monkeypatch.setattr(ar_client, "_get_ssl_context", lambda: None)
    captured = {}

    def _fake_post(url, json=None, headers=None, timeout=None, verify=None):
        captured["url"] = url
        captured["json"] = json
        captured["headers"] = headers
        return _FakeResponse(status_code=201, content=b"", headers={"Location": "/entry/1"})

    monkeypatch.setattr(ar_client.httpx, "post", _fake_post)

    payload = {"values": {"Incident Number": "INC000005423710", "Submitter": "svc-ai"}}
    result = ar_client.create_work_log(payload)

    assert captured["url"] == "https://worklog-qa.example.com/api/arsys/v1/entry/HPD:WorkLog"
    assert captured["json"] == payload
    assert captured["headers"] == {"Authorization": "AR-JWT tok123"}
    assert result == {"status_code": 201, "location": "/entry/1"}


def test_create_work_log_raises_when_base_url_unconfigured(monkeypatch):
    monkeypatch.setattr(ar_client.config, "AR_WORKLOG_API_BASE_URL", "", raising=False)

    with pytest.raises(ValueError, match="AR_WORKLOG_API_BASE_URL"):
        ar_client.create_work_log({"values": {}})
