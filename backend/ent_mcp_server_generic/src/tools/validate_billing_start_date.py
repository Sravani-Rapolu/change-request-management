from src.mcp_instance import mcp
from src.utils.validation_helpers import (
    validate_non_empty_string,
    validate_date_format,
    create_error_response,
    create_success_response
)
from typing import Any, Dict, Tuple
from datetime import datetime, timedelta
import json, logging

logger = logging.getLogger(__name__)

def _is_lumen_holiday(date: datetime) -> bool:
    """Check whether the given date falls on a Lumen corporate holiday.

    Args:
        date: The date to check.

    Returns:
        True if the date is a recognized Lumen holiday, False otherwise.
    """
    # Define Lumen holidays for 2026 (can be extended)
    lumen_holidays_2026 = [
        datetime(2026, 1, 1),   # New Year's Day
        datetime(2026, 1, 19),  # Martin Luther King Jr. Day
        datetime(2026, 5, 8),  # Global Wellness Day
        datetime(2026, 5, 25),  # Memorial Day
        datetime(2026, 7, 3),   # Independence Day (observed)
        datetime(2026, 9, 7),   # Labor Day
        datetime(2026, 11, 26), # Thanksgiving
        datetime(2026, 11, 27), # Day after Thanksgiving
        datetime(2026, 12, 24), # Christmas Eve
        datetime(2026, 12, 25), # Christmas
    ]
    
    # Check if the date matches any holiday (ignoring time component)
    date_only = datetime(date.year, date.month, date.day)
    return date_only in lumen_holidays_2026


def _get_next_working_day(date: datetime) -> datetime:
    """Return the next working day that is not a weekend or Lumen holiday.

    If the given date is already a valid working day it is returned as-is.

    Args:
        date: The starting date.

    Returns:
        The nearest future date (inclusive) that is a weekday and not a
        Lumen holiday.
    """
    next_day = date
    while next_day.weekday() >= 5 or _is_lumen_holiday(next_day):  # 5=Saturday, 6=Sunday
        next_day += timedelta(days=1)
    return next_day


def _is_last_working_day_of_month(date: datetime) -> bool:
    """Return True if no later working day exists in the same month."""
    return _get_next_working_day(date + timedelta(days=1)).month != date.month


@mcp.tool()
async def resolve_working_day(date: str, skip_month_end: bool = False) -> Dict[str, Any]:
    """Find the next valid working day on or after the given date.

    A valid working day is any weekday that does not fall on a Lumen corporate
    holiday.  If the input date is already a valid working day it is returned
    as-is.  When ``skip_month_end`` is True (SWIFT orders), the last working
    day of a month is not accepted and the date moves to the next working day.

    Args:
        date: The starting date in ``YYYY-MM-DD`` format.
        skip_month_end: If True, reject the last working day of the month
            (default ``False``).

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the calculation completed successfully.
            - result (dict | None): Contains input_date, next_working_day,
              day_of_week, days_advanced, input_is_working_day and
              month_end_adjusted when successful.  ``input_is_working_day``
              is True when the input date was already a valid working day.
              ``month_end_adjusted`` is True when the date was moved past
              the month-end working day.
            - error (dict | None): Contains 'type' and 'message' on failure.
    """
    try:
        is_valid, error_msg = validate_non_empty_string(date, "date")
        if not is_valid:
            logger.warning("Validation failed for date: %s", error_msg)
            return create_error_response("ValidationError", error_msg)

        is_valid, error_msg = validate_date_format(date, "date", "YYYY-MM-DD")
        if not is_valid:
            logger.warning("Validation failed for date: %s", error_msg)
            return create_error_response("ValidationError", error_msg)

        input_dt = datetime.strptime(date, "%Y-%m-%d")
        logger.info("get_next_working_day invoked | date=%s | skip_month_end=%s", date, skip_month_end)

        input_is_working_day = input_dt.weekday() < 5 and not _is_lumen_holiday(input_dt)
        result_dt = _get_next_working_day(input_dt)
        month_end_adjusted = bool(skip_month_end) and _is_last_working_day_of_month(result_dt)
        if month_end_adjusted:
            result_dt = _get_next_working_day(result_dt + timedelta(days=1))
        days_advanced = (result_dt - input_dt).days

        result = {
            "input_date": date,
            "input_is_working_day": input_is_working_day,
            "next_working_day": result_dt.strftime("%Y-%m-%d"),
            "day_of_week": result_dt.strftime("%A"),
            "days_advanced": days_advanced,
            "month_end_adjusted": month_end_adjusted,
        }
        logger.info(
            "get_next_working_day completed | input_is_working_day=%s | month_end_adjusted=%s | next_working_day=%s | days_advanced=%d",
            input_is_working_day,
            month_end_adjusted,
            result["next_working_day"],
            days_advanced,
        )
        return {"success": True, "result": result, "error": None}

    except Exception as e:
        logger.error("get_next_working_day failed | date=%s | error=%s", date, e, exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "CalculationError", "message": "An unexpected error occurred while calculating the next working day. Please check your input and try again."},
        }


@mcp.tool()
async def validate_billing_start_date(created_date: str, product_type: str = "QCC", lod_override: str = None) -> Dict[str, Any]:
    """Validate and calculate the Billing Start Date (BSD) according to business rules.

    Business Rules:
        1. BSD = Created Date + 30 calendar days.
        2. BSD cannot fall on a weekend or Lumen holiday; if it does, move to
           the next valid working day.
        3. If an LOD override date exists in ORION, use that date instead.

    Args:
        created_date: Ticket creation date in ``YYYY-MM-DD`` format.
        product_type: Product type identifier (default ``"QCC"``).
        lod_override: Optional LOD override date from ORION in ``YYYY-MM-DD``
            format.  When provided and valid, this date supersedes the
            calculated BSD.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the validation completed successfully.
            - result (dict | None): Contains created_date, product_type,
              preliminary_bsd, adjusted_bsd, final_bsd, bsd_day_of_week,
              lod_override_applied, validation_steps, and validation_result
              when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
    """
    try:
        # ===== INPUT VALIDATION =====
        # Validate created_date is non-empty string
        is_valid, error_msg = validate_non_empty_string(created_date, "created_date")
        if not is_valid:
            logger.warning("Validation failed for created_date: %s", error_msg)
            return create_error_response("ValidationError", error_msg)
        
        # Validate created_date format (YYYY-MM-DD)
        is_valid, error_msg = validate_date_format(created_date, "created_date", "YYYY-MM-DD")
        if not is_valid:
            logger.warning("Validation failed for created_date: %s", error_msg)
            return create_error_response("ValidationError", error_msg)
        
        # Validate product_type if provided
        if product_type:
            is_valid, error_msg = validate_non_empty_string(product_type, "product_type")
            if not is_valid:
                logger.warning("Validation failed for product_type: %s", error_msg)
                return create_error_response("ValidationError", error_msg)
        
        # Validate lod_override format if provided
        if lod_override:
            is_valid, error_msg = validate_date_format(lod_override, "lod_override", "YYYY-MM-DD")
            if not is_valid:
                logger.warning("Validation failed for lod_override: %s", error_msg)
                return create_error_response("ValidationError", error_msg)
        
        # Parse created date (validation already done above)
        created_dt = datetime.strptime(created_date, "%Y-%m-%d")
        logger.info(f"validate_bsd_tool invoked | created_date={created_date} | product_type={product_type} | lod_override={lod_override}")
        
        # Step 1: Add 30 days to created date
        preliminary_bsd = created_dt + timedelta(days=30)
        logger.debug(f"Step 1 — preliminary BSD calculated | preliminary_bsd={preliminary_bsd.strftime('%Y-%m-%d')}")
        
        validation_steps = []
        validation_steps.append(f"Step 1: Created Date = {created_date}")
        validation_steps.append(f"Step 2: Preliminary BSD = {created_date} + 30 days = {preliminary_bsd.strftime('%Y-%m-%d')}")
        
        # Step 2: Check if it's weekend or holiday
        adjusted_bsd = preliminary_bsd
        if preliminary_bsd.weekday() >= 5:
            logger.debug(f"Step 2 — BSD falls on weekend ({preliminary_bsd.strftime('%A')}), moving to next working day")
            validation_steps.append(f"Step 3: BSD falls on weekend ({preliminary_bsd.strftime('%A')})")
            adjusted_bsd = _get_next_working_day(preliminary_bsd)
            validation_steps.append(f"        Moving to next working day: {adjusted_bsd.strftime('%Y-%m-%d')}")
        elif _is_lumen_holiday(preliminary_bsd):
            logger.debug(f"Step 2 — BSD falls on a Lumen holiday, moving to next working day")
            validation_steps.append(f"Step 3: BSD falls on Lumen holiday")
            adjusted_bsd = _get_next_working_day(preliminary_bsd)
            validation_steps.append(f"        Moving to next working day: {adjusted_bsd.strftime('%Y-%m-%d')}")
        else:
            logger.debug(f"Step 2 — BSD is a valid working day ({preliminary_bsd.strftime('%A')})")
            validation_steps.append(f"Step 3: BSD is valid working day ({preliminary_bsd.strftime('%A')})")
        
        final_bsd = adjusted_bsd
        
        # Step 3: Check for LOD override from ORION
        if lod_override:
            try:
                override_dt = datetime.strptime(lod_override, "%Y-%m-%d")
                logger.info(f"Step 3 — LOD override applied | lod_override={lod_override}")
                validation_steps.append(f"Step 4: LOD Override found in ORION: {lod_override}")
                validation_steps.append(f"        Overriding calculated BSD with LOD override date")
                final_bsd = override_dt
            except ValueError:
                logger.warning(f"Step 3 — LOD override date format invalid, ignoring | lod_override={lod_override}")
                validation_steps.append(f"Step 4: LOD Override format invalid, using calculated BSD")
        else:
            logger.debug("Step 3 — No LOD override provided, using calculated BSD")
            validation_steps.append(f"Step 4: No LOD override in ORION, using calculated BSD")
        
        validation_steps.append(f"Step 5: Final BSD = {final_bsd.strftime('%Y-%m-%d')}")
        
        result = {
            "created_date": created_date,
            "product_type": product_type,
            "preliminary_bsd": preliminary_bsd.strftime("%Y-%m-%d"),
            "adjusted_bsd": adjusted_bsd.strftime("%Y-%m-%d"),
            "final_bsd": final_bsd.strftime("%Y-%m-%d"),
            "bsd_day_of_week": final_bsd.strftime("%A"),
            "lod_override_applied": bool(lod_override),
            "validation_steps": validation_steps,
            "validation_result": "PASS"
        }
        logger.info(f"validate_bsd_tool completed successfully | final_bsd={result['final_bsd']} | bsd_day_of_week={result['bsd_day_of_week']} | lod_override_applied={result['lod_override_applied']}")
        return {"success": True, "result": result, "error": None}
        
    except Exception as e:
        logger.error(f"validate_bsd_tool failed | created_date={created_date} | error={e}", exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "ValidationError", "message": "An unexpected error occurred during date validation. Please check your inputs and try again."}
        }

tool = [validate_billing_start_date, resolve_working_day]