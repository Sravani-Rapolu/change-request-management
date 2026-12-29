from src.mcp_instance import mcp
from src.utils.validation_helpers import (
    validate_non_empty_string,
    validate_date_format,
    validate_enum,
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


@mcp.tool()
async def validate_commit_date(created_date: str, product_type: str) -> Dict[str, Any]:
    """Validate and calculate the Commit Date according to product-specific business rules.

    Business Rules:
        1. Commit Date = Created Date + 30 calendar days.
        2. **QCC**: Cannot be a weekend or Lumen holiday — move to the next
           working day.
        3. **VOIP**: Cannot be a Friday, weekend, or Lumen holiday — move to
           the next working day.

    Args:
        created_date: Ticket creation date in ``YYYY-MM-DD`` format.
        product_type: Product type — must be either ``"QCC"`` or ``"VOIP"``.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the validation completed successfully.
            - result (dict | None): Contains created_date, product_type,
              preliminary_commit_date, final_commit_date,
              commit_date_day_of_week, validation_rule_applied,
              validation_steps, and validation_result when successful.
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
        
        # Validate product_type is non-empty string
        is_valid, error_msg = validate_non_empty_string(product_type, "product_type")
        if not is_valid:
            logger.warning("Validation failed for product_type: %s", error_msg)
            return create_error_response("ValidationError", error_msg)
        
        # Validate product_type is in allowed values (case-insensitive)
        product_type_upper = product_type.upper()
        is_valid, error_msg = validate_enum(product_type_upper, "product_type", ["QCC", "VOIP"])
        if not is_valid:
            logger.warning("Validation failed for product_type: %s", error_msg)
            return create_error_response("ValidationError", error_msg)
        
        product_type = product_type_upper

        logger.info(f"validate_commit_date_tool invoked | created_date={created_date} | product_type={product_type}")
        
        # Parse created date (validation already done above)
        created_dt = datetime.strptime(created_date, "%Y-%m-%d")
        
        # Step 1: Add 30 days to created date
        preliminary_commit_date = created_dt + timedelta(days=30)
        logger.debug(f"Step 1 — preliminary commit date calculated | preliminary_commit_date={preliminary_commit_date.strftime('%Y-%m-%d')}")
        
        validation_steps = []
        validation_steps.append(f"Step 1: Created Date = {created_date}")
        validation_steps.append(f"Step 2: Preliminary Commit Date = {created_date} + 30 days = {preliminary_commit_date.strftime('%Y-%m-%d')}")
        validation_steps.append(f"Step 3: Product Type = {product_type}")
        
        # Step 2: Apply product-specific validation rules
        final_commit_date = preliminary_commit_date
        
        if product_type == "QCC":
            logger.debug("Step 2 — applying QCC validation rules (no weekend or Lumen holiday)")
            validation_steps.append("Step 4: QCC Validation Rules - Cannot be weekend or Lumen holiday")
            
            if preliminary_commit_date.weekday() >= 5:
                logger.debug(f"Step 2 — QCC: commit date falls on weekend ({preliminary_commit_date.strftime('%A')}), moving to next working day")
                validation_steps.append(f"        Commit Date falls on weekend ({preliminary_commit_date.strftime('%A')})")
                final_commit_date = _get_next_working_day(preliminary_commit_date)
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            elif _is_lumen_holiday(preliminary_commit_date):
                logger.debug("Step 2 — QCC: commit date falls on a Lumen holiday, moving to next working day")
                validation_steps.append(f"        Commit Date falls on Lumen holiday")
                final_commit_date = _get_next_working_day(preliminary_commit_date)
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            else:
                logger.debug(f"Step 2 — QCC: commit date is a valid working day ({preliminary_commit_date.strftime('%A')})")
                validation_steps.append(f"        Commit Date is valid working day ({preliminary_commit_date.strftime('%A')})")
                
        elif product_type == "VOIP":
            logger.debug("Step 2 — applying VOIP validation rules (no Friday, weekend, or Lumen holiday)")
            validation_steps.append("Step 4: VOIP Validation Rules - Cannot be Friday, weekend, or Lumen holiday")
            
            if preliminary_commit_date.weekday() == 4:  # Friday
                logger.debug("Step 2 — VOIP: commit date falls on Friday, moving to next working day")
                validation_steps.append(f"        Commit Date falls on Friday")
                final_commit_date = _get_next_working_day(preliminary_commit_date + timedelta(days=1))
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            elif preliminary_commit_date.weekday() >= 5:
                logger.debug(f"Step 2 — VOIP: commit date falls on weekend ({preliminary_commit_date.strftime('%A')}), moving to next working day")
                validation_steps.append(f"        Commit Date falls on weekend ({preliminary_commit_date.strftime('%A')})")
                final_commit_date = _get_next_working_day(preliminary_commit_date)
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            elif _is_lumen_holiday(preliminary_commit_date):
                logger.debug("Step 2 — VOIP: commit date falls on a Lumen holiday, moving to next working day")
                validation_steps.append(f"        Commit Date falls on Lumen holiday")
                final_commit_date = _get_next_working_day(preliminary_commit_date)
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            else:
                logger.debug(f"Step 2 — VOIP: commit date is a valid working day ({preliminary_commit_date.strftime('%A')})")
                validation_steps.append(f"        Commit Date is valid working day ({preliminary_commit_date.strftime('%A')})")
        
        validation_steps.append(f"Step 5: Final Commit Date = {final_commit_date.strftime('%Y-%m-%d')} ({final_commit_date.strftime('%A')})")
        
        result = {
            "created_date": created_date,
            "product_type": product_type,
            "preliminary_commit_date": preliminary_commit_date.strftime("%Y-%m-%d"),
            "final_commit_date": final_commit_date.strftime("%Y-%m-%d"),
            "commit_date_day_of_week": final_commit_date.strftime("%A"),
            "validation_rule_applied": f"QCC: Weekend/Holiday check" if product_type == "QCC" else "VOIP: Friday/Weekend/Holiday check",
            "validation_steps": validation_steps,
            "validation_result": "PASS"
        }
        logger.info(f"validate_commit_date_tool completed successfully | final_commit_date={result['final_commit_date']} | commit_date_day_of_week={result['commit_date_day_of_week']} | product_type={product_type}")
        return {"success": True, "result": result, "error": None}
        
    except Exception as e:
        logger.error(f"validate_commit_date_tool failed | created_date={created_date} | product_type={product_type} | error={e}", exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "ValidationError", "message": "An unexpected error occurred during date validation. Please check your inputs and try again."}
        }

tool = validate_commit_date