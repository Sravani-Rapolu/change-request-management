"""Unit tests for src/tools/validate_billing_start_date.py.

Pure business logic — no mocking required. Covers both tools exported by the
module: ``validate_billing_start_date`` and ``resolve_working_day``.
"""
import pytest

from src.tools.validate_billing_start_date import (
    validate_billing_start_date,
    resolve_working_day,
)

pytestmark = pytest.mark.unit


async def call_bsd(**kwargs):
    return await validate_billing_start_date(**kwargs)


async def call_working_day(**kwargs):
    return await resolve_working_day(**kwargs)


class TestValidateBsdValidation:
    @pytest.mark.parametrize(
        "created_date, lod_override",
        [
            ("", None),                # empty created_date
            ("2026/06/01", None),      # wrong format
            ("2026-02-30", None),      # invalid calendar date
            ("2026-06-01", "bad"),     # invalid lod_override format
        ],
    )
    async def test_invalid_input_returns_validation_error(self, created_date, lod_override):
        result = await call_bsd(created_date=created_date, lod_override=lod_override)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        assert result["error"]["message"]


class TestValidateBsdHappyPath:
    async def test_working_day_is_unchanged(self):
        # 2026-06-01 + 30 = 2026-07-01 (Wed), a valid working day.
        result = await call_bsd(created_date="2026-06-01")

        assert result["success"] is True
        assert result["error"] is None
        res = result["result"]
        assert res["created_date"] == "2026-06-01"
        assert res["preliminary_bsd"] == "2026-07-01"
        assert res["adjusted_bsd"] == "2026-07-01"
        assert res["final_bsd"] == "2026-07-01"
        assert res["bsd_day_of_week"] == "Wednesday"
        assert res["lod_override_applied"] is False
        assert res["validation_result"] == "PASS"

    async def test_weekend_moves_to_next_working_day(self):
        # 2026-06-04 + 30 = 2026-07-04 (Saturday) -> Monday.
        result = await call_bsd(created_date="2026-06-04")

        res = result["result"]
        assert res["preliminary_bsd"] == "2026-07-04"
        assert res["adjusted_bsd"] == "2026-07-06"
        assert res["final_bsd"] == "2026-07-06"
        assert res["bsd_day_of_week"] == "Monday"

    async def test_lod_override_supersedes_calculated_bsd(self):
        result = await call_bsd(created_date="2026-06-01", lod_override="2026-08-15")

        res = result["result"]
        assert res["adjusted_bsd"] == "2026-07-01"
        assert res["final_bsd"] == "2026-08-15"
        assert res["lod_override_applied"] is True


class TestResolveWorkingDay:
    async def test_working_day_input_unchanged(self):
        # 2026-06-01 is a Monday (working day).
        result = await call_working_day(date="2026-06-01")

        assert result["success"] is True
        assert result["error"] is None
        res = result["result"]
        assert res["input_date"] == "2026-06-01"
        assert res["input_is_working_day"] is True
        assert res["next_working_day"] == "2026-06-01"
        assert res["days_advanced"] == 0
        assert res["day_of_week"] == "Monday"

    async def test_holiday_input_advances_to_next_working_day(self):
        # 2026-01-01 (New Year's Day, Thursday) is a Lumen holiday.
        result = await call_working_day(date="2026-01-01")

        res = result["result"]
        assert res["input_is_working_day"] is False
        assert res["next_working_day"] == "2026-01-02"
        assert res["days_advanced"] == 1
        assert res["day_of_week"] == "Friday"

    @pytest.mark.parametrize("date", ["", "2026/01/01", "2026-13-40"])
    async def test_invalid_input_returns_validation_error(self, date):
        result = await call_working_day(date=date)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"


class TestResolveWorkingDaySkipMonthEnd:
    async def test_month_end_accepted_when_flag_off(self):
        # 2026-04-30 (Thursday) is the last working day of April.
        result = await call_working_day(date="2026-04-30")

        res = result["result"]
        assert res["next_working_day"] == "2026-04-30"
        assert res["month_end_adjusted"] is False

    @pytest.mark.parametrize(
        "date, expected, days_advanced",
        [
            ("2026-04-30", "2026-05-01", 1),  # last calendar day is a working day
            ("2026-01-30", "2026-02-02", 3),  # Fri; Jan 31 is Saturday
            ("2026-05-29", "2026-06-01", 3),  # Fri; May 31 is Sunday
            ("2026-11-30", "2026-12-01", 1),  # Mon; last working day of November
        ],
    )
    async def test_last_working_day_moves_to_next_working_day(self, date, expected, days_advanced):
        result = await call_working_day(date=date, skip_month_end=True)

        assert result["success"] is True
        res = result["result"]
        assert res["next_working_day"] == expected
        assert res["days_advanced"] == days_advanced
        assert res["month_end_adjusted"] is True

    @pytest.mark.parametrize(
        "date, expected",
        [
            ("2026-11-25", "2026-11-25"),  # Nov 26-27 holidays but Nov 30 still ahead
            ("2026-01-31", "2026-02-02"),  # weekend rolls into next month, not month-end
            ("2026-06-15", "2026-06-15"),  # mid-month working day
        ],
    )
    async def test_non_month_end_unchanged(self, date, expected):
        result = await call_working_day(date=date, skip_month_end=True)

        res = result["result"]
        assert res["next_working_day"] == expected
        assert res["month_end_adjusted"] is False
