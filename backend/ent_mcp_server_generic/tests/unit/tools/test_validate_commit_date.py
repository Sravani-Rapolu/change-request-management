"""Unit tests for src/tools/validate_commit_date.py.

Pure business logic — no mocking required. Commit Date = Created Date + 30
calendar days, then adjusted per product-specific rules (QCC / VOIP).
"""
from datetime import datetime, timedelta

import pytest

from src.tools.validate_commit_date import validate_commit_date

pytestmark = pytest.mark.unit


async def call(**kwargs):
    return await validate_commit_date(**kwargs)


def _plus_30(created: str) -> str:
    return (datetime.strptime(created, "%Y-%m-%d") + timedelta(days=30)).strftime("%Y-%m-%d")


class TestValidateCommitDateValidation:
    @pytest.mark.parametrize(
        "created_date, product_type",
        [
            ("", "QCC"),               # empty created_date
            ("2026/06/01", "QCC"),     # wrong format
            ("2026-13-01", "QCC"),     # invalid month
            ("2026-06-01", ""),        # empty product_type
            ("2026-06-01", "XYZ"),     # invalid enum
        ],
    )
    async def test_invalid_input_returns_validation_error(self, created_date, product_type):
        result = await call(created_date=created_date, product_type=product_type)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        assert result["error"]["message"]


class TestValidateCommitDateHappyPath:
    async def test_qcc_working_day_is_unchanged(self):
        # 2026-06-01 (Mon) + 30 days = 2026-07-01 (Wed), a valid working day.
        result = await call(created_date="2026-06-01", product_type="QCC")

        assert result["success"] is True
        assert result["error"] is None
        res = result["result"]
        assert res["created_date"] == "2026-06-01"
        assert res["product_type"] == "QCC"
        assert res["preliminary_commit_date"] == "2026-07-01"
        assert res["final_commit_date"] == "2026-07-01"
        assert res["commit_date_day_of_week"] == "Wednesday"
        assert res["validation_result"] == "PASS"
        assert "QCC" in res["validation_rule_applied"]
        assert isinstance(res["validation_steps"], list) and res["validation_steps"]

    async def test_product_type_is_normalized_to_upper(self):
        result = await call(created_date="2026-06-01", product_type="qcc")

        assert result["success"] is True
        assert result["result"]["product_type"] == "QCC"

    async def test_voip_working_day_is_unchanged(self):
        result = await call(created_date="2026-06-01", product_type="VOIP")

        assert result["success"] is True
        res = result["result"]
        assert res["preliminary_commit_date"] == "2026-07-01"
        assert res["final_commit_date"] == "2026-07-01"
        assert "VOIP" in res["validation_rule_applied"]


class TestValidateCommitDateAdjustments:
    async def test_qcc_weekend_moves_to_next_working_day(self):
        # 2026-06-04 + 30 = 2026-07-04 (Saturday) -> next working day Monday.
        result = await call(created_date="2026-06-04", product_type="QCC")

        res = result["result"]
        assert res["preliminary_commit_date"] == "2026-07-04"
        assert res["final_commit_date"] == "2026-07-06"
        assert res["commit_date_day_of_week"] == "Monday"

    async def test_voip_friday_moves_to_next_working_day(self):
        # 2026-06-10 + 30 = 2026-07-10 (Friday) -> VOIP moves past the weekend.
        result = await call(created_date="2026-06-10", product_type="VOIP")

        res = result["result"]
        assert res["preliminary_commit_date"] == "2026-07-10"
        assert res["preliminary_commit_date"] == _plus_30("2026-06-10")
        assert res["final_commit_date"] == "2026-07-13"
        assert res["commit_date_day_of_week"] == "Monday"
