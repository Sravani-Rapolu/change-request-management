"""Unit tests for src/tools/swift_ticket_validation.py.

Oracle is fully mocked via the ``mock_oracle`` fixture (see conftest.py).
No live database, Key Vault, or network access is required.
"""
import pytest

import src.tools.swift_ticket_validation as tool_module
from src.tools.swift_ticket_validation import tool as swift_tool

pytestmark = [pytest.mark.unit, pytest.mark.db]

MODULE_PATH = "src.tools.swift_ticket_validation"

_COLS = [
    "PRODUCT_PACKAGE_ID",
    "TRANSACTION_ID",
    "PRODUCT_INSTANCE_ID",
    "ACTION",
    "PROPERTY_NAME",
    "PROPERTY_VALUE",
    "CUSTOMER_ID",
    "ORDER_TYPE",
    "STATUS",
]

_SAMPLE_ROW = ("446173146", "TXN-001", "INST-001", "ADD", "Service_Alias", "00/VLXX/010575/LUMN", "CID-999", "NEW", "Closed")


async def call(**kwargs):
    fn = getattr(swift_tool, "fn", swift_tool)
    return await fn(**kwargs)


# ---------------------------------------------------------------------------
# Validation tests
# ---------------------------------------------------------------------------

class TestInputValidation:
    @pytest.mark.parametrize("bad_cn", ["", "   "])
    async def test_empty_customer_number_rejected(self, mock_oracle, bad_cn):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number=bad_cn, service_aliases=["00/VLXX/010575/LUMN"])
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert result["result"] is None
        tool_module.connect_oracle.assert_not_called()

    async def test_customer_number_too_long_rejected(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number="A" * 21, service_aliases=["00/VLXX/010575/LUMN"])
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        tool_module.connect_oracle.assert_not_called()

    @pytest.mark.parametrize("bad_cn", ["3-A7@1253", "3 A71253", "3-A7!253"])
    async def test_customer_number_invalid_chars_rejected(self, mock_oracle, bad_cn):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number=bad_cn, service_aliases=["00/VLXX/010575/LUMN"])
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        tool_module.connect_oracle.assert_not_called()

    @pytest.mark.parametrize("bad_alias", [[""], ["   "], []])
    async def test_empty_service_alias_rejected_when_service_id_missing(self, mock_oracle, bad_alias):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number="2-CF5HNQ", service_aliases=bad_alias)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        tool_module.connect_oracle.assert_not_called()

    async def test_missing_service_alias_and_service_id_rejected(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number="2-CF5HNQ")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        tool_module.connect_oracle.assert_not_called()

    async def test_service_alias_too_long_rejected(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number="2-CF5HNQ", service_aliases=["A" * 201])
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        tool_module.connect_oracle.assert_not_called()

    @pytest.mark.parametrize("bad_alias", [
        ["00/VLXX/010575/LUMN@"],   # @ not allowed
        ["alias with space"],        # space not allowed
        ["alias!special"],           # ! not allowed
    ])
    async def test_service_alias_invalid_chars_rejected(self, mock_oracle, bad_alias):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number="2-CF5HNQ", service_aliases=bad_alias)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        tool_module.connect_oracle.assert_not_called()

    @pytest.mark.parametrize("bad_service_id", [["svc-123"], ["123 456"], ["123.45"]])
    async def test_service_id_non_numeric_rejected(self, mock_oracle, bad_service_id):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number="2-CF5HNQ", service_ids=bad_service_id)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        tool_module.connect_oracle.assert_not_called()

    async def test_service_id_too_long_rejected(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(customer_number="2-CF5HNQ", service_ids=["1" * 201])
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        tool_module.connect_oracle.assert_not_called()

    @pytest.mark.parametrize("bad_result", [
        {"customer_number": "", "service_aliases": ["00/VLXX/010575/LUMN"]},
        {"customer_number": "2-CF5HNQ", "service_aliases": []},
    ])
    async def test_error_response_shape_matches_helper_contract(self, mock_oracle, bad_result):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        result = await call(**bad_result)
        # create_error_response always yields exactly these three keys
        assert set(result.keys()) == {"success", "result", "error"}
        assert set(result["error"].keys()) == {"type", "message"}


# ---------------------------------------------------------------------------
# Query / response tests
# ---------------------------------------------------------------------------

class TestQuery:
    async def test_successful_query_returns_records(self, mock_oracle):
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        result = await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"]["total_records"] == 1
        assert "message" not in result["result"]

        rec = result["result"]["records"][0]
        assert rec["product_package_id"] == "446173146"
        assert rec["transaction_id"] == "TXN-001"
        assert rec["product_instance_id"] == "INST-001"
        assert rec["action"] == "ADD"
        assert rec["property_name"] == "Service_Alias"
        assert rec["property_value"] == "00/VLXX/010575/LUMN"
        assert rec["customer_id"] == "CID-999"
        assert rec["order_type"] == "NEW"
        assert rec["status"] == "Closed"

    async def test_successful_query_uses_bind_params(self, mock_oracle):
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds["CUSTOMER_NUMBER"] == "2-CF5HNQ"
        assert binds["SERVICE_INPUT"] == "00/VLXX/010575/LUMN"

    async def test_service_alias_uppercased_in_bind(self, mock_oracle):
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[], columns=_COLS)

        await call(customer_number="2-CF5HNQ", service_aliases=["00/vlxx/010575/lumn"])

        _sql, binds = cursor.execute.await_args.args
        assert binds["SERVICE_INPUT"] == "00/VLXX/010575/LUMN"

    async def test_service_id_used_when_service_alias_missing(self, mock_oracle):
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        result = await call(customer_number="2-CF5HNQ", service_ids=["123456"])

        assert result["success"] is True
        assert result["result"]["total_records"] == 1
        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds["SERVICE_INPUT"] == "123456"

    async def test_service_id_digit_string_used_when_service_alias_missing(self, mock_oracle):
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        result = await call(customer_number="2-CF5HNQ", service_ids=["123456"])

        assert result["success"] is True
        assert result["result"]["total_records"] == 1
        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds["SERVICE_INPUT"] == "123456"

    async def test_service_id_retried_when_service_alias_has_no_records(self, mock_oracle):
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        # First call with aliases returns no rows, second call with ids returns rows
        cursor.fetchall.side_effect = [[], [_SAMPLE_ROW]]

        result = await call(
            customer_number="2-CF5HNQ",
            service_aliases=["00/VLXX/010575/LUMN"],
            service_ids=["123456"],
        )

        assert result["success"] is True
        assert result["result"]["total_records"] == 1
        # First attempt with aliases, second with ids
        assert cursor.execute.await_count == 2
        _sql, binds = cursor.execute.await_args.args
        assert binds["SERVICE_INPUT"] == "123456"

    async def test_multiple_rows_all_returned(self, mock_oracle):
        rows = [
            ("446173146", "TXN-001", "INST-001", "ADD", "Service_Alias", "00/VLXX/010575/LUMN", "CID-999", "NEW"),
            ("446173147", "TXN-002", "INST-002", "ADD", "Service_Alias", "00/VLXX/010575/LUMN", "CID-999", "CHANGE"),
        ]
        mock_oracle(MODULE_PATH, rows=rows, columns=_COLS)

        result = await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        assert result["success"] is True
        assert result["result"]["total_records"] == 2
        assert len(result["result"]["records"]) == 2

    async def test_empty_result_returns_no_records_message(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[], columns=_COLS)

        result = await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"]["total_records"] == 0
        assert result["result"]["records"] == []
        assert "No records found" in result["result"]["message"]

    async def test_connection_failure_returns_connection_error(self, mock_oracle):
        mock_oracle(MODULE_PATH, connect_error=RuntimeError("tns timeout"))

        result = await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_query_failure_returns_query_error(self, mock_oracle):
        mock_oracle(MODULE_PATH, execute_error=RuntimeError("ORA-00942"))

        result = await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "QueryError"

    async def test_response_keys_always_present_on_success(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        result = await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        assert "success" in result
        assert "result" in result
        assert "error" in result
        assert "records" in result["result"]
        assert "total_records" in result["result"]
        # create_success_response always yields exactly these three keys
        assert set(result.keys()) == {"success", "result", "error"}
        assert result["error"] is None

    async def test_connection_is_closed_after_query(self, mock_oracle):
        conn, _cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        conn.close.assert_awaited()

    async def test_connection_is_closed_after_query_error(self, mock_oracle):
        conn, _cursor = mock_oracle(MODULE_PATH, execute_error=RuntimeError("bad sql"))

        await call(customer_number="2-CF5HNQ", service_aliases=["00/VLXX/010575/LUMN"])

        conn.close.assert_awaited()


# ---------------------------------------------------------------------------
# List/Multiple value tests
# ---------------------------------------------------------------------------

class TestListInputs:
    async def test_multiple_service_alias_values_batched_in_single_call(self, mock_oracle):
        """Test that multiple service_alias values are batched as comma-separated in single call."""
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        result = await call(
            customer_number="2-CF5HNQ",
            service_aliases=["00/VLXX/010575/LUMN", "00/VLXX/010575/LUMN2"],
        )

        assert result["success"] is True
        assert result["result"]["total_records"] == 1
        # All aliases sent in one query call
        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds["SERVICE_INPUT"] == "00/VLXX/010575/LUMN,00/VLXX/010575/LUMN2"

    async def test_multiple_service_id_values_batched_after_alias(self, mock_oracle):
        """Test that service_id values are batched and used after service_alias returns no records."""
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[], columns=_COLS)
        # First call with batched aliases returns no rows, second call with batched ids succeeds
        cursor.fetchall.side_effect = [[], [_SAMPLE_ROW]]

        result = await call(
            customer_number="2-CF5HNQ",
            service_aliases=["00/VLXX/010575/LUMN", "00/VLXX/010575/LUMN2"],
            service_ids=["123456", "123457"],
        )

        assert result["success"] is True
        assert result["result"]["total_records"] == 1
        # One call for batched aliases, one for batched ids
        assert cursor.execute.await_count == 2
        _sql, binds = cursor.execute.await_args.args
        assert binds["SERVICE_INPUT"] == "123456,123457"

    async def test_list_with_empty_strings_filtered_out(self, mock_oracle):
        """Test that empty/whitespace strings in lists are filtered out before batching."""
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        result = await call(
            customer_number="2-CF5HNQ",
            service_aliases=["", "   ", "00/VLXX/010575/LUMN"],
        )

        assert result["success"] is True
        assert result["result"]["total_records"] == 1
        # Only non-empty alias should be sent
        _sql, binds = cursor.execute.await_args.args
        assert binds["SERVICE_INPUT"] == "00/VLXX/010575/LUMN"

    async def test_service_id_list_with_whitespace_stripped(self, mock_oracle):
        """Test that whitespace in service_id list items is stripped when batched."""
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        await call(
            customer_number="2-CF5HNQ",
            service_ids=["  123456  ", "  123457  "],
        )

        _sql, binds = cursor.execute.await_args.args
        # Whitespace should be stripped and values batched
        assert binds["SERVICE_INPUT"] == "123456,123457"

    async def test_service_alias_list_items_uppercased(self, mock_oracle):
        """Test that all service_alias items are uppercased when batched."""
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[_SAMPLE_ROW], columns=_COLS)

        await call(
            customer_number="2-CF5HNQ",
            service_aliases=["00/vlxx/010575/lumn", "00/VLXX/010575/LUMN2"],
        )

        # All aliases should be uppercased and batched in single call
        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds["SERVICE_INPUT"] == "00/VLXX/010575/LUMN,00/VLXX/010575/LUMN2"
