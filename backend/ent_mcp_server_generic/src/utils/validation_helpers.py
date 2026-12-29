"""
Centralized validation helpers for MCP tools.

Provides reusable validation functions for input parameters across all tools.
Ensures consistent validation patterns and error messages.
"""

import re
from datetime import datetime
from typing import Optional, Dict, Any, Tuple
import html


# ==============================================================================
# Constants
# ==============================================================================

# Maximum lengths for common input types
MAX_SERVICE_ID_LEN = 25
MAX_ORDER_ID_LEN = 25
MAX_CIRCUIT_ID_LEN = 38
MAX_PIID_LEN = 38
MAX_TICKET_ID_LEN = 50
MAX_ACCOUNT_ID_LEN = 30
MAX_QUEUE_NAME_LEN = 100
MAX_BUSORG_LEN = 50
MAX_SEARCH_VALUE_LEN = 100

# Regex patterns for format validation
PATTERN_DIGITS_ONLY = re.compile(r'^\d+$')
PATTERN_ALPHANUMERIC_HYPHEN = re.compile(r'^[A-Za-z0-9-]+$')
PATTERN_CIRCUIT_ID = re.compile(r'^[A-Za-z0-9/.\-]+$')
# Same character set as PATTERN_CIRCUIT_ID, plus underscore.
PATTERN_SERVICE_ALIAS = re.compile(r'^[A-Za-z0-9/._\-]+$')
# Service ID / ECCKT format: numeric (e.g. 687608) or circuit-style
# (e.g. BDSS3485,00/VLXX/687608/LVLC) with letters, digits, slashes, commas, dots, hyphens.
PATTERN_SERVICE_ID = re.compile(r'^[A-Za-z0-9/.,\-]+$')
PATTERN_DATE_YYYY_MM_DD = re.compile(r'^\d{4}-\d{2}-\d{2}$')
PATTERN_DATE_MM_DD_YYYY = re.compile(r'^\d{2}/\d{2}/\d{4}$')
PATTERN_ISO8601_DATETIME = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$')


# ==============================================================================
# Core Validation Functions
# ==============================================================================

def validate_non_empty_string(
    value: Any,
    param_name: str
) -> Tuple[bool, Optional[str]]:
    """
    Validate that a parameter is a non-empty string.
    
    Args:
        value: The value to validate
        param_name: Name of the parameter (for error messages)
    
    Returns:
        Tuple of (is_valid, error_message)
        - (True, None) if valid
        - (False, error_message) if invalid
    """
    if not isinstance(value, str):
        return False, f"{param_name} must be a string, got {type(value).__name__}"
    
    if not value or not value.strip():
        return False, f"{param_name} cannot be empty"
    
    return True, None


def validate_string_length(
    value: str,
    param_name: str,
    max_length: int
) -> Tuple[bool, Optional[str]]:
    """
    Validate string length constraint.
    
    Args:
        value: String to validate
        param_name: Name of the parameter (for error messages)
        max_length: Maximum allowed length
    
    Returns:
        Tuple of (is_valid, error_message)
    """
    if len(value) > max_length:
        return False, f"{param_name} exceeds maximum length of {max_length} characters"
    
    return True, None


def validate_string_format(
    value: str,
    param_name: str,
    pattern: re.Pattern,
    format_description: str
) -> Tuple[bool, Optional[str]]:
    """
    Validate string matches a regex pattern.
    
    Args:
        value: String to validate
        param_name: Name of the parameter
        pattern: Compiled regex pattern
        format_description: Human-readable description of expected format
    
    Returns:
        Tuple of (is_valid, error_message)
    """
    if not pattern.match(value):
        return False, f"{param_name} has invalid format. Expected: {format_description}"
    
    return True, None


def validate_date_format(
    value: str,
    param_name: str,
    expected_format: str = "YYYY-MM-DD"
) -> Tuple[bool, Optional[str]]:
    """
    Validate date string format and logical validity.
    
    Args:
        value: Date string to validate
        param_name: Name of the parameter
        expected_format: Expected date format ("YYYY-MM-DD" or "MM/DD/YYYY")
    
    Returns:
        Tuple of (is_valid, error_message)
    """
    if expected_format == "YYYY-MM-DD":
        pattern = PATTERN_DATE_YYYY_MM_DD
        parse_format = "%Y-%m-%d"
    elif expected_format == "MM/DD/YYYY":
        pattern = PATTERN_DATE_MM_DD_YYYY
        parse_format = "%m/%d/%Y"
    else:
        return False, f"Unknown date format: {expected_format}"
    
    # Check format pattern
    if not pattern.match(value):
        return False, f"{param_name} must be in {expected_format} format"
    
    # Check logical validity (e.g., no Feb 30)
    try:
        datetime.strptime(value, parse_format)
    except ValueError as e:
        return False, f"{param_name} is not a valid date: {str(e)}"
    
    return True, None


def validate_enum(
    value: str,
    param_name: str,
    allowed_values: list
) -> Tuple[bool, Optional[str]]:
    """
    Validate that value is in allowed enumeration.
    
    Args:
        value: Value to validate
        param_name: Name of the parameter
        allowed_values: List of allowed values
    
    Returns:
        Tuple of (is_valid, error_message)
    """
    if value not in allowed_values:
        allowed_str = ", ".join(f'"{v}"' for v in allowed_values)
        return False, f"{param_name} must be one of: {allowed_str}"
    
    return True, None


def validate_numeric_range(
    value: int,
    param_name: str,
    min_value: Optional[int] = None,
    max_value: Optional[int] = None
) -> Tuple[bool, Optional[str]]:
    """
    Validate numeric value is within allowed range.
    
    Args:
        value: Numeric value to validate
        param_name: Name of the parameter
        min_value: Minimum allowed value (inclusive)
        max_value: Maximum allowed value (inclusive)
    
    Returns:
        Tuple of (is_valid, error_message)
    """
    if min_value is not None and value < min_value:
        return False, f"{param_name} must be at least {min_value}"
    
    if max_value is not None and value > max_value:
        return False, f"{param_name} must be at most {max_value}"
    
    return True, None


# ==============================================================================
# Injection Prevention
# ==============================================================================

def sanitize_for_xml(value: str) -> str:
    """
    Sanitize string for safe use in XML/SOAP payloads.
    Escapes XML special characters to prevent injection attacks.
    
    Args:
        value: String to sanitize
    
    Returns:
        Sanitized string safe for XML
    """
    return html.escape(value, quote=True)


def validate_no_sql_injection(
    value: str,
    param_name: str
) -> Tuple[bool, Optional[str]]:
    """
    Basic check for SQL injection patterns.
    Note: This is a safety net - parameterized queries are the primary defense.
    
    Args:
        value: String to validate
        param_name: Name of the parameter
    
    Returns:
        Tuple of (is_valid, error_message)
    """
    # Common SQL injection patterns
    dangerous_patterns = [
        r"('|(--)|;|\/\*|\*\/|xp_|sp_|exec|execute|declare|drop|create|alter|insert|update|delete)",
        r"(\bor\b|\band\b).*=",  # OR 1=1, AND 1=1 patterns
    ]
    
    value_lower = value.lower()
    for pattern in dangerous_patterns:
        if re.search(pattern, value_lower, re.IGNORECASE):
            return False, f"{param_name} contains potentially dangerous characters"
    
    return True, None


# ==============================================================================
# Composite Validators (Common Use Cases)
# ==============================================================================

def validate_service_id(service_id: str) -> Tuple[bool, Optional[str]]:
    """
    Validate service ID (LIMS format).
    Rules: Non-empty, alphanumeric + hyphen, max 20 chars.
    """
    # Non-empty check
    is_valid, error = validate_non_empty_string(service_id, "service_id")
    if not is_valid:
        return is_valid, error
    
    # Length check
    is_valid, error = validate_string_length(service_id, "service_id", MAX_SERVICE_ID_LEN)
    if not is_valid:
        return is_valid, error
    
    # Format check
    is_valid, error = validate_string_format(
        service_id,
        "service_id",
        PATTERN_ALPHANUMERIC_HYPHEN,
        "alphanumeric characters and hyphens only"
    )
    if not is_valid:
        return is_valid, error
    
    return True, None


def validate_order_id(order_id: str) -> Tuple[bool, Optional[str]]:
    """
    Validate order ID (EFLOW format).
    Rules: Non-empty, digits only, max 20 chars.
    """
    # Non-empty check
    is_valid, error = validate_non_empty_string(order_id, "order_id")
    if not is_valid:
        return is_valid, error
    
    # Length check
    is_valid, error = validate_string_length(order_id, "order_id", MAX_ORDER_ID_LEN)
    if not is_valid:
        return is_valid, error
    
    # Format check - digits only
    is_valid, error = validate_string_format(
        order_id,
        "order_id",
        PATTERN_DIGITS_ONLY,
        "digits only (no letters or special characters)"
    )
    if not is_valid:
        return is_valid, error
    
    return True, None


def validate_piid(service_id: str) -> Tuple[bool, Optional[str]]:
    """
    Validate PIID / Service ID for Inventory tools.
    Rules: Non-empty, alphanumeric + /.-hyphen, max 38 chars.
    Accepts purely numeric IDs (e.g. 444674011) and slash-separated IDs (e.g. 29/KXGS/807349//MS).
    """
    is_valid, error = validate_non_empty_string(service_id, "service_id")
    if not is_valid:
        return is_valid, error

    is_valid, error = validate_string_length(service_id, "service_id", MAX_PIID_LEN)
    if not is_valid:
        return is_valid, error

    is_valid, error = validate_string_format(
        service_id,
        "service_id",
        PATTERN_CIRCUIT_ID,
        "alphanumeric characters, digits, slashes, dots, and hyphens only",
    )
    if not is_valid:
        return is_valid, error

    return True, None


def validate_circuit_id(circuit_id: str) -> Tuple[bool, Optional[str]]:
    """
    Validate circuit ID (CORE format).
    Rules: Non-empty, alphanumeric + /.-, max 38 chars.
    """
    # Non-empty check
    is_valid, error = validate_non_empty_string(circuit_id, "circuit_id")
    if not is_valid:
        return is_valid, error
    
    # Length check
    is_valid, error = validate_string_length(circuit_id, "circuit_id", MAX_CIRCUIT_ID_LEN)
    if not is_valid:
        return is_valid, error
    
    # Format check
    is_valid, error = validate_string_format(
        circuit_id,
        "circuit_id",
        PATTERN_CIRCUIT_ID,
        "alphanumeric characters and /.-, only"
    )
    if not is_valid:
        return is_valid, error
    
    return True, None


def validate_ticket_id(ticket_id: str) -> Tuple[bool, Optional[str]]:
    """
    Validate ticket ID (OpsConsole format).
    Rules: Non-empty, digits only, max 50 chars.
    """
    # Non-empty check
    is_valid, error = validate_non_empty_string(ticket_id, "ticket_id")
    if not is_valid:
        return is_valid, error
    
    # Length check
    is_valid, error = validate_string_length(ticket_id, "ticket_id", MAX_TICKET_ID_LEN)
    if not is_valid:
        return is_valid, error
    
    # Format check - digits only
    is_valid, error = validate_string_format(
        ticket_id,
        "ticket_id",
        PATTERN_DIGITS_ONLY,
        "digits only"
    )
    if not is_valid:
        return is_valid, error
    
    return True, None


def validate_iso8601_datetime(value: str, param_name: str) -> Tuple[bool, Optional[str]]:
    """
    Validate ISO-8601 datetime string(s) in yyyy-MM-ddTHH:mm:ssZ format.
    Supports pipe-separated values for OR logic
    (e.g. "2026-01-01T00:00:00Z|2026-02-01T00:00:00Z").

    Args:
        value: Datetime string or pipe-separated datetime strings to validate.
        param_name: Name of the parameter (for error messages).

    Returns:
        Tuple of (is_valid, error_message).
    """
    if not isinstance(value, str) or not value.strip():
        return False, f"{param_name} must be a non-empty string"

    for part in value.split("|"):
        part = part.strip()
        if not PATTERN_ISO8601_DATETIME.match(part):
            return False, (
                f"{param_name} must be in ISO-8601 format yyyy-MM-ddTHH:mm:ssZ "
                f"(got: '{part}')"
            )
        try:
            datetime.strptime(part, "%Y-%m-%dT%H:%M:%SZ")
        except ValueError as e:
            return False, f"{param_name} contains an invalid datetime '{part}': {e}"

    return True, None


def validate_account_id(account_id: str) -> Tuple[bool, Optional[str]]:
    """
    Validate account ID (CASPER format).
    Rules: Non-empty, digits only, max 30 chars.
    """
    # Non-empty check
    is_valid, error = validate_non_empty_string(account_id, "account_id")
    if not is_valid:
        return is_valid, error
    
    # Length check
    is_valid, error = validate_string_length(account_id, "account_id", MAX_ACCOUNT_ID_LEN)
    if not is_valid:
        return is_valid, error
    
    # Format check - digits only
    is_valid, error = validate_string_format(
        account_id,
        "account_id",
        PATTERN_DIGITS_ONLY,
        "digits only"
    )
    if not is_valid:
        return is_valid, error
    
    return True, None


def validate_numeric_service_id_list(
    service_ids: Any,
    param_name: str = "service_ids",
    max_size: int = 100
) -> Tuple[bool, Optional[str], list]:
    """
    Validate and normalize a numeric service ID list.
    
    Accepts only a list of strings.
    Validates that the list is non-empty, does not exceed max_size, and each ID is a numeric string.
    
    Args:
        service_ids: List of strings (numeric service IDs)
        param_name: Name of the parameter (for error messages)
        max_size: Maximum number of service IDs allowed per request
    
    Returns:
        Tuple of (is_valid, error_message, normalized_list)
        - (True, None, ["id1", "id2", ...]) if valid
        - (False, error_message, []) if invalid
    """
    # Validate type is list
    if not isinstance(service_ids, list):
        return False, f"{param_name} must be a list of strings", []
    
    ids_list = service_ids
    
    # Check non-empty
    if not ids_list:
        return False, f"{param_name} cannot be empty", []
    
    # Check size limit
    if len(ids_list) > max_size:
        return False, f"{param_name} cannot exceed {max_size} items (got {len(ids_list)})", []
    
    # Validate each ID
    normalized = []
    for idx, service_id in enumerate(ids_list):
        # Type check
        if not isinstance(service_id, str):
            return False, f"{param_name}[{idx}] must be a string, got {type(service_id).__name__}", []
        
        # Validate numeric format (digits only)
        if not service_id or not service_id.isdigit():
            return False, f"{param_name}[{idx}] must be a numeric string (got '{service_id}')", []
        
        normalized.append(service_id)    
    return True, None, normalized


def validate_numeric_string(value: Any, param_name: str) -> Tuple[bool, Optional[str]]:
    """Validate that value is a non-empty string of digits (surrounding whitespace ignored)."""
    is_valid, error = validate_non_empty_string(value, param_name)
    if not is_valid:
        return is_valid, error

    return validate_string_format(value.strip(), param_name, PATTERN_DIGITS_ONLY, "digits only")


def validate_numeric_string_list(
    values: Any,
    param_name: str,
    max_size: int = 100
) -> Tuple[bool, Optional[str], list]:
    """Validate a non-empty list of numeric strings; returns (is_valid, error, stripped_values)."""
    if not isinstance(values, list):
        return False, f"{param_name} must be a list of strings", []

    if not values:
        return False, f"{param_name} cannot be empty", []

    if len(values) > max_size:
        return False, f"{param_name} cannot exceed {max_size} items (got {len(values)})", []

    for value in values:
        is_valid, _ = validate_numeric_string(value, param_name)
        if not is_valid:
            return False, f"{param_name} contains invalid value {value!r}. Expected: digits only", []

    return True, None, [value.strip() for value in values]


def validate_service_id_list(
    service_ids: Any,
    param_name: str = "service_ids",
    max_size: int = 100
) -> Tuple[bool, Optional[str], list]:
    """
    Validate and normalize a service ID list accepting numeric and ECCKT/circuit formats.

    Accepts a list of strings. Each ID may be numeric (e.g. "687608") or a
    circuit-style ECCKT (e.g. "BDSS3485,00/VLXX/687608/LVLC") containing letters,
    digits, slashes, commas, dots, and hyphens.

    Args:
        service_ids: List of strings (service IDs)
        param_name: Name of the parameter (for error messages)
        max_size: Maximum number of service IDs allowed per request

    Returns:
        Tuple of (is_valid, error_message, normalized_list)
        - (True, None, ["id1", "id2", ...]) if valid
        - (False, error_message, []) if invalid
    """
    if not isinstance(service_ids, list):
        return False, f"{param_name} must be a list of strings", []

    ids_list = service_ids

    if not ids_list:
        return False, f"{param_name} cannot be empty", []

    if len(ids_list) > max_size:
        return False, f"{param_name} cannot exceed {max_size} items (got {len(ids_list)})", []

    normalized = []
    for idx, service_id in enumerate(ids_list):
        if not isinstance(service_id, str):
            return False, f"{param_name}[{idx}] must be a string, got {type(service_id).__name__}", []

        stripped = service_id.strip()
        if not stripped:
            return False, f"{param_name}[{idx}] cannot be empty", []

        if len(stripped) > MAX_PIID_LEN:
            return False, f"{param_name}[{idx}] exceeds maximum length of {MAX_PIID_LEN} characters", []

        if not PATTERN_SERVICE_ID.match(stripped):
            return False, (
                f"{param_name}[{idx}] has invalid format (got '{service_id}'). "
                "Expected numeric or ECCKT-style characters (letters, digits, '/', ',', '.', '-')"
            ), []

        normalized.append(stripped)

    return True, None, normalized


# ==============================================================================
# Error Response Builder
# ==============================================================================

def create_error_response(
    error_type: str,
    error_message: str
) -> Dict[str, Any]:
    """
    Create standardized error response.
    
    Args:
        error_type: Type of error (ValidationError, ConnectionError, QueryError, etc.)
        error_message: Human-readable error message
    
    Returns:
        Standardized error response dictionary
    """
    return {
        "success": False,
        "result": None,
        "error": {
            "type": error_type,
            "message": error_message
        }
    }


def create_success_response(result: Any) -> Dict[str, Any]:
    """
    Create standardized success response.
    
    Args:
        result: The result data to return
    
    Returns:
        Standardized success response dictionary
    """
    return {
        "success": True,
        "result": result,
        "error": None
    }
