import logging
from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.common_utils import get_async_http_client
from src.utils.oracle_db import connect_oracle
from src.utils.validation_helpers import (
    validate_non_empty_string,
    validate_string_length,
    validate_string_format,
    PATTERN_ALPHANUMERIC_HYPHEN,
    create_error_response,
    MAX_BUSORG_LEN
)
import httpx
import base64
import oracledb
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

_CFG = get_tool_config("fusion_get_csp_contact")


_MANDATORY_FIELDS = ("first_name", "last_name", "email_address", "phone_number")


def _mandatory_none_to_text(body: Dict[str, Any]) -> Dict[str, Any]:
    def _is_empty(v: Any) -> bool:
        return v is None or (isinstance(v, str) and not v.strip())

    return {k: "None" if k in _MANDATORY_FIELDS and _is_empty(v) else v for k, v in body.items()}


async def _fetch_industry_fields(busorg: str, result_body: Dict[str, Any], timeout: int) -> Optional[Dict[str, str]]:
    """Populate industry fields on result_body from the customer-account API.

    Runs the OAuth client-credentials flow purely to authorize the customer
    account lookup.

    Returns:
        None when the fields are fetched successfully (or when the lookup is not
        configured). An error dict with 'type' and 'message' when the fetch fails,
        so the caller can surface a partial-success response.
    """
    api = _CFG["api"]
    customer_account_url = api.get("customer_account_url")
    if not customer_account_url:
        return None

    username = get_credential(api["user_secret_name"])
    password = get_credential(api["password_secret_name"])
    if not username or not password:
        logger.warning("Customer account credentials are not set; industry fields could not be fetched")
        return {"type": "AuthenticationError", "message": "Customer account credentials are not configured, so industry fields could not be retrieved."}

    client = get_async_http_client(timeout=timeout)
    try:
        try:
            basic_token = base64.b64encode(f"{username}:{password}".encode()).decode()
        except Exception as e:
            logger.warning("Failed to build Basic auth token for customer account lookup: %s", type(e).__name__)
            return {"type": "ConnectionError", "message": "Failed to initialize authentication for the customer account lookup."}

        token_url = api["token_url"]
        try:
            oauth_resp = await client.post(
                token_url,
                headers={"Authorization": f"Basic {basic_token}"},
                timeout=timeout,
            )
            oauth_resp.raise_for_status()
            access_token = oauth_resp.json().get("access_token")
        except (httpx.RequestError, httpx.HTTPStatusError, ValueError) as e:
            status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
            logger.warning("OAuth token request for customer account lookup failed: %s | status_code=%s", type(e).__name__, status_code)
            if status_code in (401, 403):
                return {"type": "AuthenticationError", "message": "Authentication failed while requesting an access token for the customer account lookup."}
            if isinstance(e, httpx.RequestError):
                return {"type": "ConnectionError", "message": "A network error occurred while authenticating for the customer account lookup."}
            return {"type": "QueryError", "message": "The authentication service returned an invalid response for the customer account lookup."}

        if not access_token:
            logger.warning("access_token missing from OAuth response; industry fields could not be fetched")
            return {"type": "AuthenticationError", "message": "Authentication failed: access token was not returned for the customer account lookup."}

        try:
            acct_resp = await client.get(
                customer_account_url,
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "accept": "application/json",
                    "callingApplicationKey": username,  # FUSION-KMDS-CONSUMER-KEY doubles as app key
                },
                params={"q": f"customerNumber:{busorg}"},
                timeout=timeout,
            )
            acct_resp.raise_for_status()
            acct_data = acct_resp.json()
            accounts = (
                acct_data
                if isinstance(acct_data, list)
                else acct_data.get("customerBillAccountNumber", acct_data.get("results", [acct_data]))
            )
            account = accounts[0] if accounts else {}
            result_body["industry_vertical_type"] = account.get("industryVerticalType")
            result_body["industry_sub_vertical_type"] = account.get("industrySubVerticalType")
            result_body["level3_target_tier_name"] = account.get("level3TargetTierName")
            logger.info(
                "Customer account fields fetched | industryVerticalType=%s | level3TargetTierName=%s",
                result_body["industry_vertical_type"],
                result_body["level3_target_tier_name"],
            )
            return None
        except (httpx.RequestError, httpx.HTTPStatusError, ValueError) as e:
            status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
            logger.warning(
                "Customer account API failed: %s | status_code=%s",
                type(e).__name__, status_code,
            )
            if status_code in (401, 403):
                return {"type": "AuthenticationError", "message": "Authentication failed while retrieving customer account industry fields."}
            if isinstance(e, httpx.RequestError):
                return {"type": "ConnectionError", "message": "A network error occurred while retrieving customer account industry fields."}
            return {"type": "QueryError", "message": "The customer account service returned an invalid response for industry fields."}
    except Exception as e:
        logger.warning("Unexpected error fetching customer account: %s", type(e).__name__)
        return {"type": "QueryError", "message": "An unexpected error occurred while retrieving customer account industry fields."}
    finally:
        await client.aclose()


@mcp.tool()
async def fusion_get_csp_contact(
    busorg: str,
) -> Dict[str, Any]:
    """Retrieve Customer Success Professional (CSP) contact details for a business organization.

    Queries the CDW01P Oracle database for the active account-team contact assigned
    to the specified customer, then enriches the result with customer-account
    industry fields from the Fusion customer-account API.

    Args:
        busorg: The business organization (customer) ID to look up. Required, non-empty,
            alphanumeric with hyphens allowed, max 50 characters.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the lookup succeeded. False when the contact
              was found but the customer-account industry enrichment failed; in that
              case 'result' still contains the partial contact data and 'error'
              describes the enrichment failure.
            - result (dict | None): When a contact is found, contains
              customer_number, customer_name, first_name, last_name, email_address,
              phone_number, role_name, job_title, and the industry fields. The four
              mandatory fields (first_name, last_name, email_address, phone_number)
              are the string "None" when empty. When no contact matches, contains
              message "no contact details found" plus the industry fields.
            - error (dict | None): Contains 'type' and 'message' on failure.
              Possible error types: ValidationError, ConnectionError, QueryError,
              AuthenticationError.
    """
    # ===== INPUT VALIDATION =====
    is_valid, error_msg = validate_non_empty_string(busorg, "busorg")
    if not is_valid:
        logger.warning("Validation failed for busorg: %s", error_msg)
        return create_error_response("ValidationError", error_msg)

    is_valid, error_msg = validate_string_length(busorg, "busorg", MAX_BUSORG_LEN)
    if not is_valid:
        logger.warning("Validation failed for busorg: %s", error_msg)
        return create_error_response("ValidationError", error_msg)

    # Validate format - alphanumeric and hyphens only to prevent injection
    is_valid, error_msg = validate_string_format(
        busorg,
        "busorg",
        PATTERN_ALPHANUMERIC_HYPHEN,
        "alphanumeric characters and hyphens only"
    )
    if not is_valid:
        logger.warning("Validation failed for busorg: %s", error_msg)
        return create_error_response("ValidationError", error_msg)

    logger.info("fusion_get_csp_contact called")
    timeout = _CFG["api"].get("timeout", 30)

    response_body = {"success": False, "result": None, "error": None}

    result_body = {
        "customer_number": None,
        "customer_name": None,
        "first_name": None,
        "last_name": None,
        "email_address": None,
        "phone_number": None,
        "role_name": None,
        "job_title": None,
        "industry_vertical_type": None,
        "industry_sub_vertical_type": None,
        "level3_target_tier_name": None,
    }

    # ===== FETCH CONTACT FROM CDW01P DATABASE =====
    try:
        db = _CFG["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        logger.info("Connecting to Oracle database | host=%s | port=%s | service=%s", db["host"], db["port"], db["service_name"])
        conn = await connect_oracle(
            user=get_credential(db["user_secret_name"]),
            password=get_credential(db["password_secret_name"]),
            dsn=dsn,
        )
        logger.info("Oracle database connection established successfully")
    except Exception as e:
        logger.error("Failed to connect to Oracle database: %s", type(e).__name__, exc_info=True)
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        return response_body

    try:
        async with conn:
            cursor = conn.cursor()
            await cursor.execute(_CFG["query"], {"CUST_NBR": busorg})
            rows = await cursor.fetchall()
            cols = [d[0] for d in cursor.description] if cursor.description else []
            logger.info("Query executed successfully | rows_returned=%d", len(rows))
    except Exception as e:
        logger.error("Query execution failed | error=%s", type(e).__name__, exc_info=True)
        response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
        return response_body

    contact_list = [dict(zip(cols, row)) for row in rows]
    logger.debug("Query returned %d contact(s)", len(contact_list))

    # Select a contact by preferred role priority. Only return a contact
    # if one of the preferred roles is found.
    role_priority = _CFG.get("role_priority", [])
    contact = {}
    if contact_list:
        for preferred_role in role_priority:
            contact = next(
                (c for c in contact_list if c.get("ROLE_NAME") == preferred_role),
                {},
            )
            if contact:
                break
    if not contact:
        logger.warning("No CSP contact found; fetching customer-account fields only")
        no_contact_body = {
            "message": "no contact details found",
            "industry_vertical_type": None,
            "industry_sub_vertical_type": None,
            "level3_target_tier_name": None,
        }
        no_contact_error = await _fetch_industry_fields(busorg, no_contact_body, timeout)
        response_body["result"] = no_contact_body
        if no_contact_error:
            response_body["error"] = no_contact_error
        else:
            response_body["success"] = True
        return response_body

    logger.info(
        "CSP contact found: role=%s",
        contact.get("ROLE_NAME"),
    )

    result_body["customer_number"] = contact.get("CUSTOMERNUMBER")
    result_body["customer_name"] = contact.get("CUSTOMERNAME")
    result_body["first_name"] = contact.get("EMP_FIRST_NAME")
    result_body["last_name"] = contact.get("EMP_LAST_NAME")
    result_body["email_address"] = contact.get("EMP_EMAIL_ADDR")
    result_body["phone_number"] = contact.get("EMP_PHONE_NBR")
    result_body["role_name"] = contact.get("ROLE_NAME")
    result_body["job_title"] = contact.get("EMP_JOB_TITLE_NAME")

    # Enrich with customer-account industry fields. On failure, surface the error
    # while still returning the contact data already gathered (partial success).
    industry_error = await _fetch_industry_fields(busorg, result_body, timeout)
    if industry_error:
        response_body["success"] = False
        response_body["result"] = _mandatory_none_to_text(result_body)
        response_body["error"] = industry_error
        logger.warning(
            "fusion_get_csp_contact returning partial data | industry_error=%s",
            industry_error["type"],
        )
        return response_body

    response_body["success"] = True
    response_body["result"] = _mandatory_none_to_text(result_body)
    logger.info("fusion_get_csp_contact completed successfully")
    return response_body


tool = fusion_get_csp_contact