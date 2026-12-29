from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.oracle_db import connect_oracle
from src.utils.validation_helpers import (
    validate_service_id,
    create_error_response
)
from typing import Any, Dict, List, Tuple
import oracledb, os, json, logging

logger = logging.getLogger(__name__)

_CFG = get_tool_config("lims_get_service_status")

# Parameters specification for the tool
PARAMETERS_SPEC = [{"name": "service_id", "type": "string", "description": "Service ID"}]


@mcp.tool()
async def lims_get_service_status(service_id: str) -> Dict[str, Any]:
    """Retrieve the engineering order ID and service status from LIMS for a given service ID.

    Queries the LIMS Oracle database's CIRC_STAT_HIST table to determine
    whether the service is Pending, InService, or Disconnected based on the
    ACTINS_DATE and ACTREM_DATE columns.

    Args:
        service_id: The service ID to query.  Must be a non-empty string of
            letters, digits, or hyphens, no longer than MAX_SERVICE_ID_LEN.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the query executed successfully.
            - result (dict | None): Contains 'engineering_order_id' and
              'service_status' when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
              Possible error types: ValidationError, ConnectionError, QueryError.
    """

    # Initialize response body
    response_body = {
        "success": False,
        "result": None,
        "error": None
    }

    logger.info(f"lims tool invoked | service_id={service_id}")

    # Initialize result body
    result_body = {
        "engineering_order_id": None,
        "service_status": None
    }

    # Validate input using centralized validation helper
    is_valid, error_msg = validate_service_id(service_id)
    if not is_valid:
        logger.warning(f"Input validation failed: {error_msg}")
        return create_error_response("ValidationError", error_msg)
    
    # Clean the service_id (strip whitespace)
    service_id_clean = service_id.strip()

    logger.info(f"Input validation passed | service_id={service_id_clean}")

    try:
        # Create database connection
        db = _CFG["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        logger.info("Connecting to Oracle database | host=%s | port=%s | service=%s", db["host"], db["port"], db["service_name"])
        conn = await connect_oracle(user=get_credential(db["user_secret_name"]), password=get_credential(db["password_secret_name"]), dsn=dsn)
        logger.info("Oracle database connection established successfully")
    except Exception as e:
        # Handle connection errors
        logger.error(f"Failed to connect to Oracle database: {e}", exc_info=True)
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        return response_body

    try:
        # Create cursor and execute query
        async with conn:
            cursor = conn.cursor()
            await cursor.execute(_CFG["query"], {"service_id": service_id_clean})
            rows = await cursor.fetchall()
            cols = [d[0] for d in cursor.description] if cursor.description else []
            logger.info(f"Query executed successfully | rows_returned={len(rows)} | columns={cols}")
        logger.debug("Database connection closed")
    except Exception as e:
        # Handle query errors
        logger.error(f"Query execution failed | service_id={service_id_clean} | error={e}", exc_info=True)
        response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
        response_body["success"] = False
        return response_body

    if rows:
        result_body["engineering_order_id"] = rows[0][cols.index("ENGINEERING_ORDER_ID")] if "ENGINEERING_ORDER_ID" in cols else None
        result_body["service_status"] = rows[0][cols.index("STATUS")] if "STATUS" in cols else None
        logger.debug(f"engineering_order_id resolved | value={result_body['engineering_order_id']}")
        logger.debug(f"service_status resolved | value={result_body['service_status']}")
    else:
        logger.warning(f"Query returned no rows | service_id={service_id_clean}")

    # Finalize response
    response_body["success"] = True
    response_body["result"] = result_body
    logger.info(f"lims_test_query_tool completed successfully | service_id={service_id_clean} | engineering_order_id={result_body['engineering_order_id']} | service_status={result_body['service_status']}")
    return response_body


tool = lims_get_service_status