"""Client for the AR System (Remedy) incident lookup API.

Example resource this wraps:
    https://itsmwebqa.savvis.net/arapi/dl1itsmappqa01/HPD:IncidentInterface/'Incident Number'="INC000004609554"

Response field names are not yet confirmed against a live sample, so
``map_incident_to_ticket`` matches a broad set of common HPD/Remedy field name
variants defensively. Adjust the candidate lists once a real response is available.
"""

from __future__ import annotations

import logging
import os
import re
import ssl
import threading
from pathlib import Path
from typing import Any, Dict
from urllib.parse import quote

import httpx

from . import config, keyvault

LOGGER = logging.getLogger("workflow_recommender.ar_client")

_INCIDENT_NUMBER_RE = re.compile(r"^[A-Za-z0-9_-]+$")

_ssl_context: ssl.SSLContext | None = None
_ssl_context_built = False
_ssl_context_lock = threading.Lock()


def _get_ar_api_credentials() -> tuple[str, str]:
    username = keyvault.get_secret_or_env("AR_API_USERNAME_SECRET_NAME", "AR_API_USERNAME", config.AR_API_USERNAME_SECRET_NAME)
    password = keyvault.get_secret_or_env("AR_API_PASSWORD_SECRET_NAME", "AR_API_PASSWORD", config.AR_API_PASSWORD_SECRET_NAME)
    if not username or not password:
        raise ValueError(
            "AR API credentials are not configured. Set AR_API_USERNAME_SECRET_NAME + "
            "AR_API_PASSWORD_SECRET_NAME (Key Vault) or AR_API_USERNAME + AR_API_PASSWORD (.env)."
        )
    return username, password


def _get_worklog_credentials() -> tuple[str, str]:
    username = keyvault.get_secret_or_env(
        "AR_WORKLOG_USERNAME_SECRET_NAME", "AR_WORKLOG_USERNAME", getattr(config, "AR_WORKLOG_USERNAME_SECRET_NAME", "")
    )
    password = keyvault.get_secret_or_env(
        "AR_WORKLOG_PASSWORD_SECRET_NAME", "AR_WORKLOG_PASSWORD", getattr(config, "AR_WORKLOG_PASSWORD_SECRET_NAME", "")
    )
    if not username or not password:
        raise ValueError(
            "AR WorkLog API credentials are not configured. Set AR_WORKLOG_USERNAME_SECRET_NAME + "
            "AR_WORKLOG_PASSWORD_SECRET_NAME (Key Vault) or AR_WORKLOG_USERNAME + AR_WORKLOG_PASSWORD (.env)."
        )
    return username, password


def _get_ca_cert_pem() -> str | None:
    """PEM text of an additional CA to trust for the AR API host, if configured.

    Key Vault (``AR_API_CA_CERT_SECRET_NAME``) takes precedence; ``AR_API_CA_CERT_FILE``
    is a local-only fallback for testing against a PEM file on disk. Returns None when
    neither is configured, so callers fall back to the plain AR_API_VERIFY_SSL boolean.
    """
    secret_name = os.getenv("AR_API_CA_CERT_SECRET_NAME", "").strip() or config.AR_API_CA_CERT_SECRET_NAME
    if secret_name:
        return keyvault.get_secret(secret_name)
    cert_file = os.getenv("AR_API_CA_CERT_FILE", "").strip()
    if cert_file:
        return Path(cert_file).read_text(encoding="utf-8")
    return None


def _normalize_pem(pem: str) -> str:
    """Normalize a PEM string fetched from Key Vault into valid multi-line PEM.

    Mirrors ``ent_mcp_server_generic/src/utils/common_utils.get_ssl_context``: the
    secret is stored with spaces instead of newlines between PEM lines, e.g.
    ``"-----BEGIN CERTIFICATE----- MIIDlj..."`` instead of proper line breaks.
    """
    # Step 1: handle literal "\n" escape sequences and Windows "\r\n"
    pem = pem.replace("\\n", "\n").replace("\r\n", "\n")
    # Step 2: replace spaces with newlines (PEM lines are space-separated in the secret)
    pem = pem.replace(" ", "\n")
    # Step 3: restore PEM header/footer markers broken by the space->newline replacement
    pem = pem.replace("-----BEGIN\nCERTIFICATE-----", "-----BEGIN CERTIFICATE-----")
    pem = pem.replace("-----END\nCERTIFICATE-----", "-----END CERTIFICATE-----")
    return pem.strip()


def _build_ssl_context() -> ssl.SSLContext | None:
    """SSL context trusting the system's default CAs plus the configured extra CA.

    Using ``load_verify_locations(cadata=...)`` on top of ``create_default_context()``
    ADDS the internal/self-signed CA without discarding the already-trusted public CAs
    (unlike passing ``cadata`` straight into ``create_default_context``, which replaces
    them). This avoids disabling certificate verification (AR_API_VERIFY_SSL=false)
    just to work around one host's untrusted chain.
    """
    try:
        pem = _get_ca_cert_pem()
    except Exception as exc:
        LOGGER.warning("Failed to load AR API CA certificate, falling back to AR_API_VERIFY_SSL: %s", exc, exc_info=True)
        return None
    if not pem:
        return None
    pem = _normalize_pem(pem)
    if "-----BEGIN CERTIFICATE-----" not in pem:
        LOGGER.warning(
            "AR API CA certificate does not appear to contain a valid PEM certificate, "
            "falling back to AR_API_VERIFY_SSL. PEM length: %d chars",
            len(pem),
        )
        return None
    context = ssl.create_default_context()
    try:
        context.load_verify_locations(cadata=pem)
    except ssl.SSLError as exc:
        LOGGER.warning("AR API CA certificate is invalid, falling back to AR_API_VERIFY_SSL: %s", exc, exc_info=True)
        return None
    return context


def _get_ssl_context() -> ssl.SSLContext | None:
    global _ssl_context, _ssl_context_built
    if _ssl_context_built:
        return _ssl_context
    with _ssl_context_lock:
        if not _ssl_context_built:
            _ssl_context = _build_ssl_context()
            _ssl_context_built = True
        return _ssl_context


def get_incident_by_number(incident_number: str) -> Dict[str, Any]:
    """Fetch a single incident's raw JSON payload from the AR System REST API."""
    incident_number = (incident_number or "").strip()
    if not incident_number or not _INCIDENT_NUMBER_RE.match(incident_number):
        raise ValueError(f"Invalid incident number: '{incident_number}'")

    username, password = _get_ar_api_credentials()

    base_url = config.AR_API_BASE_URL.rstrip("/")
    qualifier = f"'Incident Number'=\"{incident_number}\""
    url = f"{base_url}/arapi/{config.AR_API_SERVER}/{config.AR_API_FORM}/{quote(qualifier, safe='')}"

    ssl_context = _get_ssl_context()
    verify: bool | ssl.SSLContext = ssl_context if ssl_context is not None else config.AR_API_VERIFY_SSL

    try:
        response = httpx.get(
            url,
            auth=(username, password),
            timeout=config.AR_API_TIMEOUT_SEC,
            verify=verify,
        )
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        LOGGER.warning("AR API returned HTTP %s for incident '%s'", exc.response.status_code, incident_number, exc_info=True)
        raise ValueError(
            f"AR API returned HTTP {exc.response.status_code} for incident '{incident_number}': "
            f"{exc.response.text[:500]}"
        ) from exc
    except httpx.HTTPError as exc:
        LOGGER.warning("AR API request failed for incident '%s': %s", incident_number, exc, exc_info=True)
        raise ValueError(f"AR API request failed for incident '{incident_number}': {exc}") from exc

    try:
        return response.json()
    except ValueError as exc:
        raise ValueError(f"AR API returned a non-JSON response for incident '{incident_number}'.") from exc


def _get_worklog_jwt_token() -> str:
    """Log in to the AR WorkLog API and return a bearer JWT token.

    Fetches a fresh token on every call (no caching) since work log creation is a
    low-frequency, user-initiated action — simpler and avoids tracking token expiry.
    """
    base_url = getattr(config, "AR_WORKLOG_API_BASE_URL", "")
    if not base_url:
        raise ValueError(
            "AR_WORKLOG_API_BASE_URL is not configured for this environment "
            "(AR WorkLog creation is only configured for development/nonprod)."
        )
    username, password = _get_worklog_credentials()
    url = f"{base_url.rstrip('/')}/api/jwt/login"
    ssl_context = _get_ssl_context()
    verify: bool | ssl.SSLContext = ssl_context if ssl_context is not None else config.AR_API_VERIFY_SSL
    timeout = getattr(config, "AR_WORKLOG_TIMEOUT_SEC", 30.0)

    try:
        response = httpx.post(
            url,
            data={"username": username, "password": password},
            timeout=timeout,
            verify=verify,
        )
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        LOGGER.error("AR WorkLog JWT login returned HTTP %s", exc.response.status_code, exc_info=True)
        raise ValueError(
            f"AR WorkLog JWT login returned HTTP {exc.response.status_code}: {exc.response.text[:300]}"
        ) from exc
    except httpx.HTTPError as exc:
        LOGGER.error("AR WorkLog JWT login request failed: %s", exc, exc_info=True)
        raise ValueError(f"AR WorkLog JWT login request failed: {exc}") from exc

    token = response.text.strip().strip('"').strip()
    if not token:
        raise ValueError("AR WorkLog JWT login returned an empty token.")
    return token


def create_work_log(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Create an HPD:WorkLog entry via the AR System REST API.

    ``payload`` must be the Remedy REST API's own request shape:
    ``{"values": {"Incident Number": ..., "Submitter": ..., "Status": ..., ...}}``.
    Obtains a fresh JWT bearer token (via ``/api/jwt/login``) and uses it to
    authenticate the ``POST /api/arsys/v1/entry/HPD:WorkLog`` call.
    """
    base_url = getattr(config, "AR_WORKLOG_API_BASE_URL", "")
    if not base_url:
        raise ValueError(
            "AR_WORKLOG_API_BASE_URL is not configured for this environment "
            "(AR WorkLog creation is only configured for development/nonprod)."
        )
    token = _get_worklog_jwt_token()
    url = f"{base_url.rstrip('/')}/api/arsys/v1/entry/HPD:WorkLog"
    ssl_context = _get_ssl_context()
    verify: bool | ssl.SSLContext = ssl_context if ssl_context is not None else config.AR_API_VERIFY_SSL
    timeout = getattr(config, "AR_WORKLOG_TIMEOUT_SEC", 30.0)

    try:
        response = httpx.post(
            url,
            json=payload,
            headers={"Authorization": f"AR-JWT {token}"},
            timeout=timeout,
            verify=verify,
        )
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        LOGGER.error("AR WorkLog creation returned HTTP %s", exc.response.status_code, exc_info=True)
        raise ValueError(
            f"AR WorkLog creation returned HTTP {exc.response.status_code}: {exc.response.text[:500]}"
        ) from exc
    except httpx.HTTPError as exc:
        LOGGER.error("AR WorkLog creation request failed: %s", exc, exc_info=True)
        raise ValueError(f"AR WorkLog creation request failed: {exc}") from exc

    # 201 Created typically returns an empty body with the new entry's URL in Location.
    if response.content:
        try:
            return response.json()
        except ValueError:
            pass
    return {"status_code": response.status_code, "location": response.headers.get("Location", "")}


def _extract_field_dict(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Locate the actual field/value dict within common AR System response shapes."""
    if not isinstance(raw, dict):
        return {}
    entries = raw.get("entries")
    if isinstance(entries, list) and entries:
        first = entries[0]
        if isinstance(first, dict):
            values = first.get("values")
            if isinstance(values, dict):
                return values
            return first
    values = raw.get("values")
    if isinstance(values, dict):
        return values
    fields = raw.get("fields")
    if isinstance(fields, dict):
        return fields
    # This AR System REST endpoint wraps the field dict under a single
    # top-level "Request ID" key, e.g. {"INC...|INC...": {field: value, ...}}.
    if len(raw) == 1:
        (only_value,) = raw.values()
        if isinstance(only_value, dict):
            return only_value
    return raw


def _normalize_key(key: str) -> str:
    return re.sub(r"[^a-z0-9]", "", key.lower())


# Internal ticket key -> candidate raw field name variants (normalized comparison).
_FIELD_CANDIDATES: Dict[str, list[str]] = {
    "Incident_Number": ["incidentnumber", "incidentid", "hpdincidentnumber"],
    "Short_Description": ["summary", "shortdescription"],
    # "detaileddecription" (missing 's') matches this AR form's actual (misspelled) field name.
    "Detailed_Description": ["detaileddescription", "detaileddecription", "notes"],
    "Description": ["description", "detaileddescription", "detaileddecription"],
    "Service_Type": ["servicetype"],
    "Assigned_Group": ["assignedgroup", "supportgroupname", "assignedsupportorganization"],
    "CI": ["ci", "hpdci", "configurationitem"],
    "Customer_Organization": ["customerorganization", "company"],
    "Company": ["company"],
    "Priority": ["priority"],
    "Status": ["status"],
}


def map_incident_to_ticket(raw: Dict[str, Any], incident_number: str) -> Dict[str, str]:
    """Map a raw AR System incident payload to the ticket dict shape used by
    /recommend and /recommend/generate."""
    field_dict = _extract_field_dict(raw)
    normalized = {_normalize_key(str(k)): v for k, v in field_dict.items()}

    ticket: Dict[str, str] = {}
    for ticket_key, candidates in _FIELD_CANDIDATES.items():
        for candidate in candidates:
            value = normalized.get(candidate)
            if value not in (None, ""):
                ticket[ticket_key] = str(value)
                break

    # Always trust the number the caller asked for, regardless of what the API returned.
    ticket["Incident_Number"] = incident_number
    return ticket
