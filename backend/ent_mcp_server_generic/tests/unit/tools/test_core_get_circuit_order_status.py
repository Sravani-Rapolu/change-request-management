"""Unit tests for src/tools/core_get_circuit_order_status.py.

Oracle is fully mocked via the ``mock_oracle`` fixture (see conftest.py), so
these run fast in CI with no credentials and no network.
"""
import pytest

import src.tools.core_get_circuit_order_status as core_module
from src.tools.core_get_circuit_order_status import tool as core_tool

pytestmark = [pytest.mark.unit, pytest.mark.db]

MODULE_PATH = "src.tools.core_get_circuit_order_status"

CORE_COLUMNS = [
    "ORDER_STATUS",
    "MEET_POINT_CD",
    "CARRIER_NAME",
    "INSTALL_ORDER_ID",
    "CARRIER_CIRCUIT_ID",
]


async def call(**kwargs):
    return await core_tool(**kwargs)


class TestCoreValidation:
    """Invalid input must be rejected BEFORE any DB connection is attempted."""

    @pytest.mark.parametrize(
        "circuit_id",
        [
            "",              # empty
            "bad id!",       # space + invalid char
            "A" * 39,        # exceeds MAX_CIRCUIT_ID_LEN (38)
            "circuit@1",     # invalid special character
        ],
    )
    async def test_invalid_input_returns_validation_error_without_db(
        self, mock_oracle, circuit_id
    ):
        mock_oracle(MODULE_PATH, rows=[], columns=CORE_COLUMNS)

        result = await call(circuit_id=circuit_id)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        assert result["error"]["message"]
        core_module.connect_oracle.assert_not_called()


class TestCoreQuery:
    async def test_successful_query_maps_full_row_and_uses_bind_params(self, mock_oracle):
        rows = [("CLS", "NO MEET POINT", "LUMEN", "ORD123", "CKT-CARRIER-1")]
        _conn, cursor = mock_oracle(MODULE_PATH, rows=rows, columns=CORE_COLUMNS)

        result = await call(circuit_id="100-ABC-200")

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == {
            "ORDER_STATUS": "CLS",
            "MEET_POINT_CD": "NO MEET POINT",
            "CARRIER_NAME": "LUMEN",
            "CARRIER_CIRCUIT_ID": "CKT-CARRIER-1",
            "INSTALL_ORDER_ID": "ORD123",
            "HYBRID": False,
        }
        # Parameterized query with the hyphen-split circuit id (second segment).
        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds == {"P_CIRCUIT_ID": "ABC"}

    async def test_no_hyphen_circuit_id_used_verbatim_in_bind(self, mock_oracle):
        _conn, cursor = mock_oracle(MODULE_PATH, rows=[], columns=CORE_COLUMNS)

        await call(circuit_id="PLAINCIRCUIT")

        _sql, binds = cursor.execute.await_args.args
        assert binds == {"P_CIRCUIT_ID": "PLAINCIRCUIT"}

    async def test_empty_result_set_returns_none_fields(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[], columns=CORE_COLUMNS)

        result = await call(circuit_id="ABC123")

        assert result["success"] is True
        assert result["result"] == {
            "ORDER_STATUS": None,
            "MEET_POINT_CD": None,
            "CARRIER_NAME": None,
            "CARRIER_CIRCUIT_ID": None,
            "INSTALL_ORDER_ID": None,
            "HYBRID": False,
        }
        assert result["error"] is None

    @pytest.mark.parametrize(
        "carrier_name",
        [
            "Level 3 Communications",
            "LEVEL 3 COMMUNICATIONS",
            "TW Telecom",
            "tw telecom",
            "Lumen, TW Telecom",
        ],
    )
    async def test_hybrid_carrier_sets_hybrid_true(self, mock_oracle, carrier_name):
        rows = [("CLS", "NO MEET POINT", carrier_name, "ORD123", "CKT-CARRIER-2")]
        mock_oracle(MODULE_PATH, rows=rows, columns=CORE_COLUMNS)

        result = await call(circuit_id="ABC123")

        assert result["success"] is True
        assert result["result"]["HYBRID"] is True

    @pytest.mark.parametrize("carrier_name", ["LUMEN", "CenturyLink", ""])
    async def test_non_hybrid_carrier_sets_hybrid_false(self, mock_oracle, carrier_name):
        rows = [("CLS", "NO MEET POINT", carrier_name, "ORD123", "CKT-CARRIER-3")]
        mock_oracle(MODULE_PATH, rows=rows, columns=CORE_COLUMNS)

        result = await call(circuit_id="ABC123")

        assert result["success"] is True
        assert result["result"]["HYBRID"] is False

    async def test_connection_failure_returns_connection_error(self, mock_oracle):
        mock_oracle(MODULE_PATH, connect_error=RuntimeError("cannot connect"))

        result = await call(circuit_id="ABC123")

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_query_failure_returns_query_error(self, mock_oracle):
        _conn, _cursor = mock_oracle(
            MODULE_PATH, execute_error=RuntimeError("bad sql")
        )
        # DatabaseError is a MagicMock on the fake oracledb; make it a real
        # exception class so the RuntimeError falls through to the generic
        # handler that maps to QueryError.
        core_module.oracledb.DatabaseError = type("_DBErr", (Exception,), {})

        result = await call(circuit_id="ABC123")

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "QueryError"
        # Connection must be released even when the query fails.
        _conn.close.assert_awaited_once()
