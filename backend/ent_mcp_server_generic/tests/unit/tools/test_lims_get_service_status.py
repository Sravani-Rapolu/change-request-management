"""Unit tests for src/tools/lims_get_service_status.py.

Oracle is fully mocked via the ``mock_oracle`` fixture (see conftest.py).
"""
import pytest

import src.tools.lims_get_service_status as lims_module
from src.tools.lims_get_service_status import tool as lims_tool

pytestmark = [pytest.mark.unit, pytest.mark.db]

MODULE_PATH = "src.tools.lims_get_service_status"

LIMS_COLUMNS = ["ENGINEERING_ORDER_ID", "STATUS"]


async def call(**kwargs):
    return await lims_tool(**kwargs)


class TestLimsValidation:
    @pytest.mark.parametrize(
        "service_id",
        [
            "",             # empty
            "bad id",       # space
            "svc/1",        # slash not allowed (alphanumeric + hyphen only)
            "A" * 26,       # exceeds MAX_SERVICE_ID_LEN (25)
        ],
    )
    async def test_invalid_input_returns_validation_error_without_db(
        self, mock_oracle, service_id
    ):
        mock_oracle(MODULE_PATH, rows=[], columns=LIMS_COLUMNS)

        result = await call(service_id=service_id)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        assert result["error"]["message"]
        lims_module.connect_oracle.assert_not_called()


class TestLimsQuery:
    async def test_successful_query_maps_full_row_and_uses_bind_params(self, mock_oracle):
        rows = [("EO123", "InService")]
        _conn, cursor = mock_oracle(MODULE_PATH, rows=rows, columns=LIMS_COLUMNS)

        result = await call(service_id="SVC-001")

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == {
            "engineering_order_id": "EO123",
            "service_status": "InService",
        }
        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds == {"service_id": "SVC-001"}

    async def test_empty_result_set_still_succeeds(self, mock_oracle):
        mock_oracle(MODULE_PATH, rows=[], columns=LIMS_COLUMNS)

        result = await call(service_id="SVC-001")

        assert result["success"] is True
        assert result["result"] == {
            "engineering_order_id": None,
            "service_status": None,
        }
        assert result["error"] is None

    async def test_connection_failure_returns_connection_error(self, mock_oracle):
        mock_oracle(MODULE_PATH, connect_error=RuntimeError("cannot connect"))

        result = await call(service_id="SVC-001")

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_query_failure_returns_query_error(self, mock_oracle):
        conn, _cursor = mock_oracle(MODULE_PATH, execute_error=RuntimeError("bad sql"))

        result = await call(service_id="SVC-001")

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "QueryError"
        conn.close.assert_awaited_once()
