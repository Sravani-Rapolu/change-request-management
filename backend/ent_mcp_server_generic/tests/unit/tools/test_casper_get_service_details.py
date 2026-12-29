"""Unit tests for src/tools/casper_get_service_details.py.

Worked example of a DB-backed tool test: Oracle is fully mocked via the
``mock_oracle`` fixture (see conftest.py), so these run fast in CI with no
credentials and no network.

The tool is a FastMCP FunctionTool; call the underlying coroutine via ``.fn``.
"""
import pytest

import src.tools.casper_get_service_details as casper_module
from src.tools.casper_get_service_details import tool as casper_tool

pytestmark = [pytest.mark.unit, pytest.mark.db]

CASPER_COLUMNS = [
    "PRODUCT_ACCOUNT_ID",
    "BILL_EFF_END_DATE",
    "CIRCUIT_ID",
    "SERVICE_ID",
    "UBI",
    "OCCURRENCE_NUMBER",
]


async def call(**kwargs):
    """Invoke the underlying async function of the FunctionTool."""
    return await casper_tool(**kwargs)


class TestCasperValidation:
    """Invalid input must be rejected BEFORE any DB connection is attempted."""

    @pytest.mark.parametrize(
        "billing, services",
        [
            ("", ["SVC1"]),           # empty account
            ("12AB34", ["SVC1"]),     # non-digit account
            ("1" * 31, ["SVC1"]),     # account exceeds max length
            ("123456", ["bad id!"]),  # invalid service id
            ("123456", [""]),         # empty service id
        ],
    )
    async def test_invalid_input_returns_validation_error_without_db(
        self, mock_oracle, billing, services
    ):
        mock_oracle(
            "src.tools.casper_get_service_details", rows=[], columns=CASPER_COLUMNS
        )

        result = await call(
            billing_account_number=billing, circuit_or_service_id_list=services
        )

        # Full response contract on validation failure.
        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        assert result["error"]["message"]
        # Fail-fast: the database must never be touched on invalid input.
        casper_module.connect_oracle.assert_not_called()


class TestCasperQuery:
    async def test_successful_query_maps_full_row_and_uses_bind_params(self, mock_oracle):
        rows = [("PID1", None, "CIRC1", "SVC1", "UBI1", 1)]
        _conn, cursor = mock_oracle(
            "src.tools.casper_get_service_details", rows=rows, columns=CASPER_COLUMNS
        )

        result = await call(
            billing_account_number="123456",
            circuit_or_service_id_list=["SVC1", "SVC2"],
        )

        # Full contract + complete column-to-value mapping.
        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == {
            "PRODUCT_ACCOUNT_ID": "PID1",
            "BILL_EFF_END_DATE": None,
            "CIRCUIT_ID": "CIRC1",
            "SERVICE_ID": "SVC1",
            "UBI": "UBI1",
            "OCCURRENCE_NUMBER": 1,
        }
        # The query runs exactly once and uses bind parameters (no string
        # interpolation of user input), with the service IDs comma-joined.
        cursor.execute.assert_awaited_once()
        _sql, binds = cursor.execute.await_args.args
        assert binds == {
            "CUSTOMER_ACCT_ID": "123456",
            "SERVICE_OR_CIRCUIT_IDS": "SVC1,SVC2",
        }

    async def test_empty_result_set_still_succeeds(self, mock_oracle):
        mock_oracle(
            "src.tools.casper_get_service_details", rows=[], columns=CASPER_COLUMNS
        )

        result = await call(
            billing_account_number="123456", circuit_or_service_id_list=["SVC1"]
        )

        assert result["success"] is True
        assert result["result"] == {}
        assert result["error"] is None

    async def test_connection_failure_returns_connection_error(self, mock_oracle):
        mock_oracle(
            "src.tools.casper_get_service_details",
            connect_error=RuntimeError("cannot connect"),
        )

        result = await call(
            billing_account_number="123456", circuit_or_service_id_list=["SVC1"]
        )

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_query_failure_returns_query_error(self, mock_oracle):
        mock_oracle(
            "src.tools.casper_get_service_details",
            execute_error=RuntimeError("bad sql"),
        )

        result = await call(
            billing_account_number="123456", circuit_or_service_id_list=["SVC1"]
        )

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "QueryError"
