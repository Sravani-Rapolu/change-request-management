"""Unit tests for src/utils/validation_helpers.py.

Pure functions — no mocking required. This is the highest-ROI suite and the
template for validating every shared helper.
"""
import pytest

from src.utils import validation_helpers as vh

pytestmark = pytest.mark.unit


class TestValidateNonEmptyString:
    def test_valid(self):
        assert vh.validate_non_empty_string("abc", "p") == (True, None)

    @pytest.mark.parametrize("bad", ["", "   ", None, 123, [], {}])
    def test_invalid(self, bad):
        ok, err = vh.validate_non_empty_string(bad, "p")
        assert ok is False and err


class TestValidateStringLength:
    def test_within_limit(self):
        assert vh.validate_string_length("abc", "p", 5) == (True, None)

    def test_at_limit(self):
        assert vh.validate_string_length("abcde", "p", 5) == (True, None)

    def test_over_limit(self):
        ok, err = vh.validate_string_length("abcdef", "p", 5)
        assert ok is False and "p" in err


class TestValidateAccountId:
    def test_valid_digits(self):
        assert vh.validate_account_id("123456789") == (True, None)

    def test_rejects_letters(self):
        ok, err = vh.validate_account_id("12A45")
        assert ok is False and err

    def test_rejects_empty(self):
        ok, _ = vh.validate_account_id("")
        assert ok is False

    def test_rejects_over_max_length(self):
        ok, _ = vh.validate_account_id("1" * (vh.MAX_ACCOUNT_ID_LEN + 1))
        assert ok is False


class TestValidateServiceId:
    @pytest.mark.parametrize("val", ["ABC-123", "svc001", "A-B-C"])
    def test_valid(self, val):
        assert vh.validate_service_id(val) == (True, None)

    @pytest.mark.parametrize("val", ["bad id", "svc@1", "svc/1", ""])
    def test_invalid(self, val):
        ok, _ = vh.validate_service_id(val)
        assert ok is False


class TestValidateOrderId:
    def test_valid(self):
        assert vh.validate_order_id("123456") == (True, None)

    @pytest.mark.parametrize("val", ["12A4", "12-34", ""])
    def test_invalid(self, val):
        ok, _ = vh.validate_order_id(val)
        assert ok is False


class TestValidateCircuitId:
    @pytest.mark.parametrize("val", ["BTTN.123456..AMRC.654321..01", "A/B-C.1"])
    def test_valid(self, val):
        assert vh.validate_circuit_id(val) == (True, None)

    @pytest.mark.parametrize("val", ["circuit id", "circ@id", ""])
    def test_invalid(self, val):
        ok, _ = vh.validate_circuit_id(val)
        assert ok is False


class TestValidateTicketId:
    def test_valid(self):
        assert vh.validate_ticket_id("987654321") == (True, None)

    @pytest.mark.parametrize("val", ["12A4", ""])
    def test_invalid(self, val):
        ok, _ = vh.validate_ticket_id(val)
        assert ok is False


class TestValidateNumericString:
    @pytest.mark.parametrize("val", ["0", "554298961", " 554298961 "])
    def test_valid(self, val):
        assert vh.validate_numeric_string(val, "p") == (True, None)

    @pytest.mark.parametrize("val", ["", "   ", "12A4", "12-34", "1.5", "-1", "²", None, 123])
    def test_invalid(self, val):
        ok, err = vh.validate_numeric_string(val, "p")
        assert ok is False and "p" in err


class TestValidateNumericStringList:
    def test_valid_returns_stripped_values(self):
        assert vh.validate_numeric_string_list(["1", " 22 "], "ids") == (True, None, ["1", "22"])

    @pytest.mark.parametrize("val", [None, "123", ("1",), []])
    def test_invalid_container(self, val):
        ok, err, normalized = vh.validate_numeric_string_list(val, "ids")
        assert ok is False and "ids" in err and normalized == []

    def test_exceeds_max_size(self):
        ok, err, _ = vh.validate_numeric_string_list(["1", "2", "3"], "ids", max_size=2)
        assert ok is False and "exceed 2" in err

    def test_at_max_size(self):
        ok, _, _ = vh.validate_numeric_string_list(["1", "2"], "ids", max_size=2)
        assert ok is True

    @pytest.mark.parametrize("bad", ["A1", "", 5])
    def test_invalid_item_reports_value(self, bad):
        ok, err, normalized = vh.validate_numeric_string_list(["1", bad], "ids")
        assert ok is False and f"invalid value {bad!r}" in err and normalized == []


class TestValidateIso8601Datetime:
    def test_valid_single(self):
        assert vh.validate_iso8601_datetime("2026-01-01T00:00:00Z", "d") == (True, None)

    def test_valid_pipe_separated(self):
        ok, _ = vh.validate_iso8601_datetime(
            "2026-01-01T00:00:00Z|2026-02-01T12:30:00Z", "d"
        )
        assert ok is True

    @pytest.mark.parametrize("val", ["2026-01-01", "not-a-date", "", "2026-13-01T00:00:00Z"])
    def test_invalid(self, val):
        ok, _ = vh.validate_iso8601_datetime(val, "d")
        assert ok is False


class TestValidateNoSqlInjection:
    def test_clean_value_passes(self):
        assert vh.validate_no_sql_injection("normalValue", "p")[0] is True

    @pytest.mark.parametrize("payload", ["1 OR 1=1", "'; DROP TABLE x;--", "1; exec sp_who"])
    def test_flags_injection(self, payload):
        ok, _ = vh.validate_no_sql_injection(payload, "p")
        assert ok is False


class TestResponseBuilders:
    def test_error_response_shape(self):
        r = vh.create_error_response("ValidationError", "bad")
        assert r == {
            "success": False,
            "result": None,
            "error": {"type": "ValidationError", "message": "bad"},
        }

    def test_success_response_shape(self):
        r = vh.create_success_response({"a": 1})
        assert r["success"] is True
        assert r["result"] == {"a": 1}
        assert r["error"] is None
