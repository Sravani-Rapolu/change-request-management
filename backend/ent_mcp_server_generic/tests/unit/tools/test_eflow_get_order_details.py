"""Unit tests for src/tools/eflow_get_order_details.py.

Oracle is fully mocked via the ``mock_oracle`` fixture (see conftest.py).
"""
import pytest

import src.tools.eflow_get_order_details as eflow_module
from src.tools.eflow_get_order_details import tool as eflow_tool

pytestmark = [pytest.mark.unit, pytest.mark.db]

MODULE_PATH = "src.tools.eflow_get_order_details"

EFLOW_COLUMNS = ["SERVICE_TYPE_CD", "GROUP_SLS_ORD_ID"]


async def call(**kwargs):
    return await eflow_tool(**kwargs)


class TestEflowValidation:
    @pytest.mark.parametrize(
        "order_id",
        [
            "",           # empty
            "abc123",     # non-digit
            "12-34",      # hyphen not allowed (digits only)
            "1" * 26,     # exceeds MAX_ORDER_ID_LEN (25)
        ],
    )
    async def test_invalid_input_returns_validation_error_without_db(
        self, mock_oracle, order_id
    ):
        mock_oracle(MODULE_PATH, rows=[], columns=EFLOW_COLUMNS)

        result = await call(order_id=order_id)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        assert result["error"]["message"]
        eflow_module.connect_oracle.assert_not_called()


class TestEflowQuery:
    async def test_successful_query_maps_full_row_and_uses_bind_params(self, mock_oracle):
        rows = [("SVC_TYPE", "GRP123")]
        _conn, cursor = mock_oracle(MODULE_PATH, rows=rows, columns=EFLOW_COLUMNS)

        result = await call(order_id="123456")

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == {
            "service_type_cd": "SVC_TYPE",
            "group_sls_ord_id": "GRP123",
        }
        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds == {"order_id": "123456"}

    async def test_empty_result_set_still_succeeds(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[], columns=EFLOW_COLUMNS)

        result = await call(order_id="123456")

        assert result["success"] is True
        assert result["result"] == {
            "service_type_cd": None,
            "group_sls_ord_id": None,
        }
        assert result["error"] is None

    async def test_connection_failure_returns_connection_error(self, mock_oracle):
        mock_oracle(MODULE_PATH, connect_error=RuntimeError("cannot connect"))

        result = await call(order_id="123456")

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_query_failure_returns_query_error(self, mock_oracle):
        conn, _cursor = mock_oracle(MODULE_PATH, execute_error=RuntimeError("bad sql"))

        result = await call(order_id="123456")

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "QueryError"
        conn.close.assert_awaited_once()
