from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.oracle_db import connect_oracle
from src.utils.validation_helpers import validate_circuit_id, create_error_response
from typing import Any, Dict, Tuple
import oracledb, os, json, logging

logger = logging.getLogger(__name__)

_CFG = get_tool_config("core_get_circuit_order_status")

PARAMETERS_SPEC = [{"name": "circuit_id", "type": "string", "description": "circuit id"}]


def _is_hybrid_carrier(carrier_name: Any) -> bool:
    """Return True when CARRIER_NAME contains a carrier listed in hybrid_carrier_names."""
    if not carrier_name:
        return False
    name = str(carrier_name).casefold()
    return any(hybrid.casefold() in name for hybrid in _CFG["hybrid_carrier_names"])

@mcp.tool()
async def core_get_circuit_order_status(circuit_id: str) -> Dict[str, Any]:
    """Retrieve the order status, meet-point, carrier details and hybrid flag for a given circuit ID.

    Queries the CORE Oracle database to find the ORDER_STATUS_CD for the first
    INS-action order matching the circuit and resolves the human-readable
    meet-point description via the MEET_POINT_DEF lookup table. HYBRID is true
    when CARRIER_NAME matches a carrier in hybrid_carrier_names (tools.yaml).

    Args:
        circuit_id: The circuit identifier to look up.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the query executed successfully.
            - result (dict | None): Contains 'ORDER_STATUS', 'MEET_POINT_CD',
              'CARRIER_NAME', 'CARRIER_CIRCUIT_ID', 'INSTALL_ORDER_ID' and
              'HYBRID' (bool) when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
              Possible error types: ValidationError, ConnectionError, QueryError.
    """

    response_body = {
        "success": False,
        "result": None,
        "error": None
    }

    result_body = {
        "ORDER_STATUS": None,
        "MEET_POINT_CD": None,
        "CARRIER_NAME": None,
        "CARRIER_CIRCUIT_ID": None,
        "INSTALL_ORDER_ID": None,
        "HYBRID": False
    }

    logger.info(f"core tool invoked | circuit_id={circuit_id}")

    # Validate input using centralized validation helper
    is_valid, error_msg = validate_circuit_id(circuit_id)
    if not is_valid:
        logger.warning(f"Input validation failed: {error_msg}")
        return create_error_response("ValidationError", error_msg)

    # Clean the circuit_id (strip whitespace)
    circuit_id_clean = circuit_id.strip()
    if "-" in circuit_id_clean:
        # If the circuit_id contains hyphens, keep only the last segment after the last hyphen
        circuit_id_clean = circuit_id_clean.split("-")[1]

    logger.debug(f"Input validation passed | circuit_id={circuit_id_clean}")

    try:
        db = _CFG["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        logger.info("Connecting to Oracle database | host=%s | port=%s | service=%s", db["host"], db["port"], db["service_name"])
        conn = await connect_oracle(user=get_credential(db["user_secret_name"]), password=get_credential(db["password_secret_name"]), dsn=dsn)
        logger.info("Oracle database connection established successfully")
    except Exception as e:
        logger.error(f"Failed to connect to Oracle database: {e}", exc_info=True)
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        return response_body

    try:
        async with conn:
            cursor = conn.cursor()

            # Query to get the ORDER_STATUS
            await cursor.execute(_CFG["query"], {"P_CIRCUIT_ID": circuit_id_clean})
            rows = await cursor.fetchall()
            cols = [d[0] for d in cursor.description] if cursor.description else []
            logger.info(f"CORE query executed | rows_returned={len(rows)}")

            result_body["ORDER_STATUS"] = rows[0][cols.index("ORDER_STATUS")] if rows and len(rows) > 0 else None
            result_body["MEET_POINT_CD"] = rows[0][cols.index("MEET_POINT_CD")] if rows and len(rows) > 0 else None
            result_body["CARRIER_NAME"] = rows[0][cols.index("CARRIER_NAME")] if rows and len(rows) > 0 else None
            result_body["INSTALL_ORDER_ID"] = rows[0][cols.index("INSTALL_ORDER_ID")] if rows and len(rows) > 0 else None
            result_body["CARRIER_CIRCUIT_ID"] = rows[0][cols.index("CARRIER_CIRCUIT_ID")] if rows and len(rows) > 0 else None
            result_body["HYBRID"] = _is_hybrid_carrier(result_body["CARRIER_NAME"])

        logger.debug("Database connection closed")

        response_body["success"] = True
        response_body["result"] = result_body
        logger.info(f"core_test_query_tool completed successfully | circuit_id={circuit_id_clean} | ORDER_STATUS={result_body['ORDER_STATUS']} | MEET_POINT_CD={result_body['MEET_POINT_CD']}")
        return response_body
        
    except oracledb.DatabaseError as e:
        error_obj, = e.args
        logger.error(f"DatabaseError encountered | circuit_id={circuit_id_clean} | code={error_obj.code} | message={error_obj.message}", exc_info=True)
        response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
        return response_body
    except Exception as e:
        logger.error(f"Unexpected error in core_test_query_tool | circuit_id={circuit_id_clean} | error={e}", exc_info=True)
        response_body["error"] = {"type": "QueryError", "message": "An unexpected error occurred. Please try again later."}
        return response_body

tool = core_get_circuit_order_status