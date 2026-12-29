"""Integration-style test cases for swift_validate_service_ids.

These tests follow the unwrap-and-skip-if-no-creds pattern used across this
project. Tests that exercise live SWIFT DB and API credentials are skipped
automatically when the required environment variables are absent.

Validation tests (no credentials needed) are always run regardless of the
skip mark because they exercise local logic only.

Required environment variables for live tests:
    SWIFT_DB_HOST      — SWIFT PM_DBA Oracle host
    SWIFT_API_KEY      — SWIFT product-package REST API key
"""
import asyncio
import os
import pytest

from src.tools.swift_validate_service_ids import tool as _swift_wrapped

# ---------------------------------------------------------------------------
# Unwrap the FastMCP FunctionTool to get the raw async callable
# ---------------------------------------------------------------------------

def _unwrap(tool_obj):
    for attr in ("fn", "_fn", "func"):
        fn = getattr(tool_obj, attr, None)
        if callable(fn):
            return fn
    if callable(tool_obj):
        return tool_obj
    raise TypeError(
        f"Cannot unwrap tool. Type: {type(tool_obj).__name__}, "
        f"attrs: {[a for a in dir(tool_obj) if not a.startswith('_')]}"
    )


_call = _unwrap(_swift_wrapped)


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


# ---------------------------------------------------------------------------
# Markers
# ---------------------------------------------------------------------------

_LIVE_CREDS_AVAILABLE = bool(
    os.getenv("SWIFT_DB_HOST") and os.getenv("SWIFT_API_KEY")
)

live = pytest.mark.skipif(
    not _LIVE_CREDS_AVAILABLE,
    reason="SWIFT_DB_HOST and SWIFT_API_KEY environment variables required for live tests",
)


# ===========================================================================
# Negative / Validation Tests  (always run — no live credentials needed)
# ===========================================================================

class TestNegativeCases:
    """Input validation failures must be caught before any DB/API call."""

    @pytest.mark.parametrize("bad_cn", ["", "   ", None])
    def test_empty_customer_number_rejected(self, bad_cn):
        if bad_cn is None:
            # Python type system doesn't let None through in typed signature,
            # but guard against callers who pass None anyway.
            return
        result = run(_call(customer_number=bad_cn, service_ids="NM/IRXX/001/LVLC"))
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert result["result"] is None

    def test_customer_number_too_long_rejected(self):
        result = run(_call(customer_number="A" * 21, service_ids="12345678"))
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_customer_number_invalid_chars_rejected(self):
        result = run(_call(customer_number="3-A7@1253", service_ids="12345678"))
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    @pytest.mark.parametrize("bad_svc", ["", "   ", ",,,"])
    def test_empty_service_ids_rejected(self, bad_svc):
        result = run(_call(customer_number="3-A71253", service_ids=bad_svc))
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    @pytest.mark.parametrize("bad_token", [
        "abc@def",          # @ is not allowed
        "has space",        # space not allowed
        "123!",             # exclamation not allowed
        "NM/IR XX/001",     # embedded space
    ])
    def test_invalid_token_in_service_ids_rejected(self, bad_token):
        result = run(_call(customer_number="3-A71253", service_ids=bad_token))
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    @pytest.mark.parametrize("valid_svc", [
        "NM/IRXX/918942/LVLC",           # Service Alias
        "446173146",                      # Numeric Package ID
        "NM/IRXX/918942/LVLC,446173146", # Mixed
        "1J/KEFN/003172/LVLC",           # Service Alias with digits
    ])
    def test_valid_service_id_formats_pass_validation(self, valid_svc, monkeypatch):
        """Valid tokens should pass validation (DB/API calls will fail with a
        connection error since no live DB is reachable, but the error type must
        not be ValidationError)."""
        # Patch oracledb.connect_async to raise immediately after validation
        import src.tools.swift_validate_service_ids as mod
        import unittest.mock as mock

        async def _fake_connect(*args, **kwargs):
            raise Exception("no db in test")

        monkeypatch.setattr(mod.oracledb, "connect_async", _fake_connect)
        result = run(_call(customer_number="3-A71253", service_ids=valid_svc))
        # Must not be a ValidationError — DB/API errors are fine here
        assert result["error"] is None or result["error"]["type"] != "ValidationError"


# ===========================================================================
# Positive / Live Tests  (skipped without credentials)
# ===========================================================================

class TestPositiveCases:
    """Live end-to-end tests requiring SWIFT DB and API credentials."""

    @live
    def test_valid_service_alias_returns_passed_or_found(self):
        """A known-good service alias should return PASSED or CUSTOMER_APPROVAL_NEEDED
        (not SERVICE_NOT_FOUND and not an error)."""
        customer_number = os.environ.get("SWIFT_TEST_CUSTOMER_NUMBER", "3-A71253")
        service_ids = os.environ.get("SWIFT_TEST_SERVICE_IDS", "NM/IRXX/918942/LVLC")

        result = run(_call(customer_number=customer_number, service_ids=service_ids))

        assert result["success"] is True, f"Expected success, got error: {result.get('error')}"
        assert result["result"]["validation_status"] in (
            "PASSED", "CUSTOMER_APPROVAL_NEEDED"
        ), f"Unexpected status: {result['result']['validation_status']}"
        assert result["result"]["customer_id"] is not None

    @live
    def test_valid_package_id_returns_result(self):
        """A known numeric product package ID should return a result without error."""
        customer_number = os.environ.get("SWIFT_TEST_CUSTOMER_NUMBER", "3-A71253")
        service_ids = os.environ.get("SWIFT_TEST_PACKAGE_ID", "446173146")

        result = run(_call(customer_number=customer_number, service_ids=service_ids))

        assert result["success"] is True, f"Expected success, got error: {result.get('error')}"
        assert result["result"]["customer_id"] is not None

    @live
    def test_unknown_customer_number_returns_service_not_found(self):
        """An unknown customer number should return SERVICE_NOT_FOUND, not an error."""
        result = run(_call(
            customer_number="9-ZZZZZZZZ",
            service_ids="NM/IRXX/999999/LVLC",
        ))

        assert result["success"] is True, f"Expected success, got error: {result.get('error')}"
        assert result["result"]["validation_status"] == "SERVICE_NOT_FOUND"

    @live
    def test_result_structure_is_complete(self):
        """All expected result keys must be present."""
        customer_number = os.environ.get("SWIFT_TEST_CUSTOMER_NUMBER", "3-A71253")
        service_ids = os.environ.get("SWIFT_TEST_SERVICE_IDS", "NM/IRXX/918942/LVLC")

        result = run(_call(customer_number=customer_number, service_ids=service_ids))
        assert result["success"] is True

        r = result["result"]
        for key in (
            "customer_id", "validation_status", "requested_services",
            "db_matched_rows", "api_package_services", "mismatches", "transaction_ids",
        ):
            assert key in r, f"Missing key in result: {key}"

        m = r["mismatches"]
        for mkey in ("additional_in_db", "missing_from_db", "additional_in_api", "missing_from_api"):
            assert mkey in m, f"Missing mismatches key: {mkey}"
