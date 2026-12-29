"""Unit tests for the pure helper functions in src/tools/green_mcp_tool.py.

``green_mcp_tool`` is a multi-step orchestrator that fans out to the other
(DB/HTTP) tools. Those integrated paths are exercised by the individual tool
suites and integration tests; here we cover the module's pure, side-effect-free
helpers that shape and normalize data.
"""
from datetime import datetime

import pytest

import src.tools.green_mcp_tool as green

pytestmark = pytest.mark.unit


class TestSmallHelpers:
    def test_as_str_none_becomes_empty(self):
        assert green._as_str(None) == ""

    def test_as_str_stringifies(self):
        assert green._as_str(123) == "123"

    @pytest.mark.parametrize(
        "value, expected",
        [(True, "PASSED"), (False, "FAILED"), (None, "FAILED"), ("x", "FAILED")],
    )
    def test_success_to_pass_fail(self, value, expected):
        assert green._success_to_pass_fail(value) == expected

    def test_extract_ops_payload_unwraps_result(self):
        assert green._extract_ops_payload({"result": {"a": 1}}) == {"a": 1}

    def test_extract_ops_payload_returns_input_when_no_result(self):
        assert green._extract_ops_payload({"a": 1}) == {"a": 1}


class TestHolidayHelpers:
    def test_new_year_is_holiday(self):
        assert green._is_lumen_holiday_2026(datetime(2026, 1, 1)) is True

    def test_regular_weekday_is_not_holiday(self):
        assert green._is_lumen_holiday_2026(datetime(2026, 6, 2)) is False

    def test_next_working_day_skips_weekend(self):
        # 2026-07-04 is a Saturday -> next working day is Monday 2026-07-06.
        result = green._get_next_working_day_2026(datetime(2026, 7, 4))
        assert result == datetime(2026, 7, 6)

    def test_next_working_day_returns_same_when_working_day(self):
        result = green._get_next_working_day_2026(datetime(2026, 6, 2))
        assert result == datetime(2026, 6, 2)


class TestRetrieveTicket:
    def test_maps_flat_payload(self):
        ops_input = {
            "success": True,
            "result": {
                "ticket_id": "T1",
                "billing_account_number": "BAN1",
                "service_id": "SVC1",
                "customer_number": "CUST1",
                "queue_name": "Q1",
            },
        }
        data = green.retrieve_ticket(ops_input)
        assert data.ticket_id == "T1"
        assert data.billing_account_number == "BAN1"
        assert data.service_id == "SVC1"
        assert data.customer_number == "CUST1"
        assert data.queue_name == "Q1"
        assert data.extraction_successful is True

    def test_reads_camel_case_and_nested_customer(self):
        ops_input = {
            "ticketId": "T2",
            "ban": "BAN2",
            "customer": {"customerName": "Acme", "customerNumber": "CUST2"},
            "queueName": "Q2",
        }
        data = green.retrieve_ticket(ops_input)
        assert data.ticket_id == "T2"
        assert data.billing_account_number == "BAN2"
        assert data.customer_name == "Acme"
        assert data.customer_number == "CUST2"
        assert data.queue_name == "Q2"
