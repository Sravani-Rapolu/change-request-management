"""MCP tool: swift_ticket_validation

Retrieves SWIFT service details from PM_DBA Oracle database for a given
customer number and service alias.
"""

import logging
from typing import Any, Dict, List, Optional

import oracledb

from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.oracle_db import connect_oracle
from src.utils.validation_helpers import (
    PATTERN_ALPHANUMERIC_HYPHEN,
    PATTERN_DIGITS_ONLY,
    PATTERN_SERVICE_ALIAS,
    create_error_response,
    create_success_response,
    validate_non_empty_string,
    validate_string_format,
    validate_string_length,
)

logger = logging.getLogger(__name__)

_CFG = get_tool_config("swift_ticket_validation")

_MAX_CUSTOMER_NUMBER_LEN = 20
_MAX_SERVICE_ALIAS_LEN = 200
_MAX_SERVICE_ID_LEN = 200


@mcp.tool()
async def swift_ticket_validation(
    customer_number: str,
    service_aliases: Optional[List[str]] = None,
    service_ids: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Retrieve SWIFT service details from PM_DBA for a customer number and service alias/service ID.

    Queries PM_DBA.PRODUCT_PROPERTIES joined with PRODUCT_INSTANCE,
    PRODUCT_TRANSACTION, and ORDER_PACKAGE_DETAIL to return all matching
    service records.

    Args:
        customer_number: Customer number from the ticket (e.g. ``"2-CF5HNQ"``).
            Alphanumeric and hyphens only, max 20 characters.
        service_aliases: Optional list of Service Aliases to look up (e.g. ``["00/VLXX/010575/LUMN"]``).
            Each alias is alphanumeric with ``/``, ``.``, ``-``, ``_`` characters, max 200 characters per alias.
        service_ids: Optional list of Service IDs to use as fallback lookup values when
            ``service_aliases`` is missing or returns no records. Each ID must be digits only, max 200 characters.

    Returns:
        A dictionary with the following structure:

        - **success** (bool): Whether the query completed without error.
        - **result** (dict | None): Present when successful:
            - *records* (list[dict]): Matched rows, each containing
              ``product_package_id``, ``transaction_id``,
              ``product_instance_id``, ``action``, ``property_name``,
              ``property_value``, ``customer_id``, ``order_type``, ``status``.
            - *total_records* (int): Number of matched rows.
            - *message* (str): Included only when no records are found.
        - **error** (dict | None): Contains ``type`` and ``message`` on failure.
          Error types: ``ValidationError``, ``ConnectionError``, ``QueryError``.
    """

    try:
        db = _CFG["database"]
        user = get_credential(db["user_secret_name"])
        password = get_credential(db["password_secret_name"])

       

        logger.info(
            "swift_ticket_validation invoked | customer_number=%s | service_aliases=%s | service_ids=%s",
            customer_number, service_aliases, service_ids,
        )

        is_valid, err = validate_non_empty_string(customer_number, "customer_number")
        if not is_valid:
            return create_error_response("ValidationError", err or "customer_number is invalid")

        is_valid, err = validate_string_length(customer_number, "customer_number", _MAX_CUSTOMER_NUMBER_LEN)
        if not is_valid:
            return create_error_response("ValidationError", err or "customer_number exceeds maximum length")

        is_valid, err = validate_string_format(
            customer_number, "customer_number", PATTERN_ALPHANUMERIC_HYPHEN,
            "alphanumeric characters and hyphens only",
        )
        if not is_valid:
            return create_error_response("ValidationError", err or "customer_number has invalid format")

        lookup_candidates = []
        service_aliases_clean = [alias.strip().upper() for alias in service_aliases if isinstance(alias, str) and alias.strip()] if service_aliases else []
        service_ids_clean = [str(sid).strip() for sid in service_ids if sid is not None and str(sid).strip()] if service_ids else []

        if not service_aliases_clean and not service_ids_clean:
            return create_error_response("ValidationError", "Either service_aliases or service_ids is required")

        for alias in service_aliases_clean:
            is_valid, err = validate_string_length(alias, "service_aliases", _MAX_SERVICE_ALIAS_LEN)
            if not is_valid:
                return create_error_response("ValidationError", err or "service_alias exceeds maximum length")

            is_valid, err = validate_string_format(
                alias, "service_aliases", PATTERN_SERVICE_ALIAS,
                "alphanumeric characters with /, ., -, _ only",
            )
            if not is_valid:
                return create_error_response("ValidationError", err or "service_alias has invalid format")

        for sid in service_ids_clean:
            is_valid, err = validate_string_length(sid, "service_ids", _MAX_SERVICE_ID_LEN)
            if not is_valid:
                return create_error_response("ValidationError", err or "service_id exceeds maximum length")

            is_valid, err = validate_string_format(
                sid, "service_ids", PATTERN_DIGITS_ONLY,
                "digits only",
            )
            if not is_valid:
                return create_error_response("ValidationError", err or "service_id has invalid format")

        # The query accepts a single comma-separated :SERVICE_INPUT and splits it
        # internally, so batch all aliases (then all IDs as fallback) per attempt.
        if service_aliases_clean:
            lookup_candidates.append(("service_alias", ",".join(service_aliases_clean)))
        if service_ids_clean:
            lookup_candidates.append(("service_id", ",".join(service_ids_clean)))

        customer_number_clean = customer_number.strip()
    except Exception as e:
        logger.error("Unexpected error during validation: %s", e, exc_info=True)
        return create_error_response(
            "ValidationError",
            "An unexpected error occurred during validation. Please check your inputs and try again.",
        )

    logger.info(
        "Input validation passed | customer_number=%s | lookup_candidates=%s",
        customer_number_clean, [candidate_name for candidate_name, _ in lookup_candidates],
    )

    dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
    try:
        logger.info(
            "Connecting to Oracle | host=%s | port=%s | service=%s",
            db["host"], db["port"], db["service_name"],
        )
        conn = await connect_oracle(user=user, password=password, dsn=dsn)
        logger.info("Oracle connection established")
    except Exception as exc:
        logger.error("Oracle connection failed: %s", exc, exc_info=True)
        return create_error_response(
            "ConnectionError",
            "Unable to connect to the SWIFT database. Please try again later.",
        )

    try:
        async with conn:
            cursor = conn.cursor()
            rows = []
            cols = []
            lookup_used = lookup_candidates[-1][0]
            lookup_value_used = lookup_candidates[-1][1]

            for lookup_name, lookup_value in lookup_candidates:
                logger.info(
                    "Executing query | customer_number=%s | %s=%s",
                    customer_number_clean, lookup_name, lookup_value,
                )
                await cursor.execute(
                    _CFG["query"],
                    {"CUSTOMER_NUMBER": customer_number_clean, "SERVICE_INPUT": lookup_value},
                )
                rows = await cursor.fetchall()
                cols = [d[0].upper() for d in cursor.description] if cursor.description else []
                logger.info("Query using %s returned %d row(s)", lookup_name, len(rows))
                lookup_used = lookup_name
                lookup_value_used = lookup_value
                if rows:
                    break
        logger.debug("Oracle connection closed")

        records: List[Dict[str, Any]] = []
        for row in rows:
            row_dict = dict(zip(cols, row))
            records.append({
                "product_package_id": str(row_dict.get("PRODUCT_PACKAGE_ID") or ""),
                "transaction_id": str(row_dict.get("TRANSACTION_ID") or ""),
                "product_instance_id": str(row_dict.get("PRODUCT_INSTANCE_ID") or ""),
                "action": str(row_dict.get("ACTION") or ""),
                "property_name": str(row_dict.get("PROPERTY_NAME") or ""),
                "property_value": str(row_dict.get("PROPERTY_VALUE") or ""),
                "customer_id": str(row_dict.get("CUSTOMER_ID") or ""),
                "order_type": str(row_dict.get("ORDER_TYPE") or ""),
                "status": str(row_dict.get("STATUS") or ""),
            })

        result: Dict[str, Any] = {"records": records, "total_records": len(records)}
        if not records:
            result["message"] = "No records found for the provided customer_number and service_aliases/service_ids."
            logger.info(
                "No records found | customer_number=%s | last_lookup=%s | lookup_value=%s",
                customer_number_clean, lookup_used, lookup_value_used,
            )

        logger.info("swift_ticket_validation completed | total_records=%d", len(records))
        return create_success_response(result)

    except Exception as exc:
        logger.error("Query error: %s", exc, exc_info=True)
        return create_error_response(
            "QueryError",
            "An error occurred while querying the SWIFT database.",
        )


tool = swift_ticket_validation

