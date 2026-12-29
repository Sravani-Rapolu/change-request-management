from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.oracle_db import connect_oracle
from src.utils.validation_helpers import (
    validate_order_id,
    create_error_response
)
from typing import Any, Dict, Tuple
import oracledb, os, json, logging

logger = logging.getLogger(__name__)

_CFG = get_tool_config("eflow_get_order_details")

# Parameters specification for the tool
PARAMETERS_SPEC = [{"name": "order_id", "type": "string", "description": "Engineering Order ID from LIMS"}]

@mcp.tool()
async def eflow_get_order_details(order_id: str) -> Dict[str, Any]:
    """Retrieve SERVICE_TYPE_CD and GROUP_SLS_ORD_ID for a given engineering order ID.

    Queries the EFLOW Oracle database's order_header table using a parameterized
    query.  Input is strictly validated before any database call is made.

    Args:
        order_id: Engineering Order ID from LIMS.  Must be a non-empty,
            digits-only string no longer than MAX_ORDER_ID_LEN characters.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the query executed successfully.
            - result (dict | None): Contains 'service_type_cd' and
              'group_sls_ord_id' when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
              Possible error types: ValidationError, ConnectionError, QueryError.
    """
    # Initialize response body
    response_body = {
        "success": False,
        "result": None,
        "error": None
    }

    logger.info(f"eflow_test_query_tool invoked | order_id={order_id}")

    # Initialize result body
    result_body = {
        "service_type_cd": None,
        "group_sls_ord_id": None
    }

    # Validate input using centralized validation helper
    is_valid, error_msg = validate_order_id(order_id)
    if not is_valid:
        logger.warning(f"Input validation failed: {error_msg}")
        return create_error_response("ValidationError", error_msg)
    
    # Clean the order_id (strip whitespace)
    order_id_stripped = order_id.strip()

    logger.info(f"Input validation passed | order_id={order_id_stripped}")

    try:
        # Establish database connection
        db = _CFG["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        logger.info("Connecting to Oracle database | host=%s | port=%s | service=%s", db["host"], db["port"], db["service_name"])
        conn = await connect_oracle(user=get_credential(db["user_secret_name"]), password=get_credential(db["password_secret_name"]), dsn=dsn)
        logger.info("Oracle database connection established successfully")
    except Exception as e:
        # Handle connection errors
        logger.error(f"Failed to connect to Oracle database: {e}", exc_info=True)
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        response_body["success"] = False
        return response_body
    
    try:
        # Execute query
        async with conn:
            cursor = conn.cursor()
            await cursor.execute(_CFG["query"], {"order_id": order_id_stripped})
            rows = await cursor.fetchall()
            # Map column names to their values
            cols = [d[0] for d in cursor.description] if cursor.description else []
            logger.info(f"Query executed successfully | rows_returned={len(rows)} | columns={cols}")
        logger.debug("Database connection closed")
    except Exception as e:
        # Handle query errors
        logger.error(f"Query execution failed | order_id={order_id_stripped} | error={e}", exc_info=True)
        response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
        response_body["success"] = False
        return response_body

    # Extract values if rows are returned
    if rows:
        result_body["service_type_cd"] = rows[0][cols.index("SERVICE_TYPE_CD")] if "SERVICE_TYPE_CD" in cols else None
        result_body["group_sls_ord_id"] = rows[0][cols.index("GROUP_SLS_ORD_ID")] if "GROUP_SLS_ORD_ID" in cols else None
        logger.debug(f"service_type_cd resolved | value={result_body['service_type_cd']}")
        logger.debug(f"group_sls_ord_id resolved | value={result_body['group_sls_ord_id']}")
    else:
        logger.warning(f"Query returned no rows | order_id={order_id_stripped}")

    # Finalize response
    response_body["success"] = True
    response_body["result"] = result_body
    logger.info(f"eflow_test_query_tool completed successfully | order_id={order_id_stripped} | service_type_cd={result_body['service_type_cd']} | group_sls_ord_id={result_body['group_sls_ord_id']}")
    return response_body

tool = eflow_get_order_details