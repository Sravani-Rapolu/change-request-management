from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.oracle_db import connect_oracle
from src.utils.validation_helpers import (
    validate_account_id,
    validate_service_id,
    create_error_response
)
from typing import Any, List, Dict, Tuple
import oracledb, os, json, logging

logger = logging.getLogger(__name__)

_CFG = get_tool_config("casper_get_service_details")

PARAMETERS_SPEC = [
    {"name": "billing_account_number", "type": "string", "description": "billing account number (digits only)"},
    {"name": "service_id", "type": "string", "description": "service ID (alphanumeric with optional hyphens)"}
]

@mcp.tool()
async def casper_get_service_details(billing_account_number: str, circuit_or_service_id_list: List[str]) -> Dict[str, Any]:
    """Retrieve service details from the CASPER Oracle database for a given billing account and service ID.

    Queries CASPER to obtain PRODUCT_ACCOUNT_ID, BILL_EFF_END_DATE, CIRCUIT_ID,
    SERVICE_ID, UBI, and OCCURRENCE_NUMBER using a multi-CTE Oracle query that
    de-duplicates across PRD_ACCT_CMP_GRP, TPV_PACG_STAGE, PRD_ACCT_CMP, and
    TPV_PAC_STAGE tables.

    Args:
        billing_account_number: The customer billing account number (digits only).
        circuit_or_service_id_list: A list of service identifiers (alphanumeric with optional hyphens).

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the query executed and returned results.
            - result (dict | None): Contains PRODUCT_ACCOUNT_ID, BILL_EFF_END_DATE,
              CIRCUIT_ID, SERVICE_ID, UBI, and OCCURRENCE_NUMBER when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
              Possible error types: ValidationError, ConnectionError, QueryError.
    """
    logger.info(
        f"casper tool invoked | billing_account_number_length={len(billing_account_number) if isinstance(billing_account_number, str) else 'N/A'} | circuit_or_service_id_list_length={len(circuit_or_service_id_list) if isinstance(circuit_or_service_id_list, list) else 'N/A'}"
    )

    response_body = {"success": False, "result": None, "error": None}
    # result_body = {"PRODUCT_ACCOUNT_ID": None, "BILL_EFF_END_DATE": None, "CIRCUIT_ID": None, "SERVICE_ID": None, "UBI": None}

    # Validate billing_account_number using centralized helper
    is_valid, error_msg = validate_account_id(billing_account_number)
    if not is_valid:
        logger.warning(f"Input validation failed for billing_account_number: {error_msg}")
        return create_error_response("ValidationError", error_msg)
    
    for id in circuit_or_service_id_list:
        # Validate service_id using centralized helper
        is_valid, error_msg = validate_service_id(id)
        if not is_valid:
            logger.warning(f"Input validation failed for service_id: {error_msg}")
            return create_error_response("ValidationError", error_msg)
    
    # Clean the inputs (strip whitespace)
    billing_acct_clean = billing_account_number.strip()
    circuit_or_service_id_list_clean = [id.strip() for id in circuit_or_service_id_list]
    circuit_or_service_id_list_comma_separated = ",".join(circuit_or_service_id_list_clean)
    logger.info(f"Cleaned circuit_or_service_id_list: {circuit_or_service_id_list_comma_separated}")

    logger.info(f"Input validation passed")

    try:
        db = _CFG["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        logger.info("Connecting to Oracle database | host=%s | port=%s | service=%s", db["host"], db["port"], db["service_name"])
        conn = await connect_oracle(
            user=get_credential(db["user_secret_name"]),
            password=get_credential(db["password_secret_name"]),
            dsn=dsn
        )
        logger.info("Oracle database connection established successfully")
    except Exception as e:
        logger.error(f"Failed to connect to Oracle database: {e}", exc_info=True)
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        return response_body

    try:
        async with conn:
            cursor = conn.cursor()
        
            # Execute merged query: Get all fields in a single query
            try:
                await cursor.execute(
                    _CFG["validation_query"],
                    {"CUSTOMER_ACCT_ID": billing_acct_clean, "SERVICE_OR_CIRCUIT_IDS": circuit_or_service_id_list_comma_separated}
                )
                rows = await cursor.fetchall()
                cols = [d[0] for d in cursor.description] if cursor.description else []
                logger.info(f"Query executed successfully | rows_returned={len(rows)} | columns={cols}")
            except Exception as e:
                logger.error(f"Query execution failed | service_id={circuit_or_service_id_list_clean} | error={e}", exc_info=True)
                response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
                return response_body
        logger.debug("Database connection closed")

        result_body = dict()
        if rows:
            logger.debug("Processing rows of query results")
            result_body = dict(zip(cols, rows[0]))
            # result_body["columns"] = cols
            # result_body["rows"] = [list(row) for row in rows]
            # result_body["row_count"] = len(rows)
            logger.info(f"Query returned {len(rows)} rows | service_id={circuit_or_service_id_list_comma_separated} | billing_account_number_length={len(billing_acct_clean)}")
        else:
            logger.warning(
                f"Query returned no rows | service_id={circuit_or_service_id_list_comma_separated} | billing_account_number_length={len(billing_acct_clean)}"
            )


        # if not result_body:
        #     logger.warning(
        #         f"No service details found for the given billing account and service IDs | billing_account_number={billing_acct_clean} | circuit_or_service_id_list={circuit_or_service_id_list_clean}"
        #     )
        #     try:
        #         await cursor.execute(_CFG["circuit_check_query"], {"CUSTOMER_ACCT_ID": billing_acct_clean})
        #         rows = await cursor.fetchall()
        #         cols = [d[0] for d in cursor.description] if cursor.description else []
        #         logger.info(f"Query executed successfully | rows_returned={len(rows)} | columns={cols}")
        #     except Exception as e:
        #         logger.error(f"Query execution failed | service_id={circuit_or_service_id_list_clean} | error={e}", exc_info=True)
        #         response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
        #         return response_body
            
        #     if rows:
        #         logger.debug("Processing rows of query results for circuit check")
        #         circuit_ids = [circuit_id for (circuit_id,) in rows]
        #         result_body["circuit_ids_for_given_ban"] = circuit_ids
        #         logger.info(f"Query returned {len(rows)} rows for circuit check | service_id={circuit_or_service_id_list_comma_separated} | billing_account_number_length={len(billing_acct_clean)}")
            
        response_body["success"] = True
        response_body["result"] = result_body
        logger.info(
            f"casper_test_query_tool completed successfully | circuit_or_service_id_list_comma_separated={circuit_or_service_id_list_comma_separated}"
        )
        return response_body
    
    except Exception as e:
        # Unexpected errors
        logger.error(f"Unexpected error in casper_test_query_tool | circuit_or_service_id_list_comma_separated={circuit_or_service_id_list_comma_separated} | error={e}", exc_info=True)
        response_body["error"] = {"type": "QueryError", "message": "An unexpected error occurred. Please try again later."}
        return response_body

tool = casper_get_service_details