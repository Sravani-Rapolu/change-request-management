import os
from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.common_utils import get_async_http_client
from src.utils.validation_helpers import (
    validate_non_empty_string,
    validate_string_length,
    validate_iso8601_datetime,
    create_error_response,
    MAX_QUEUE_NAME_LEN
)
import httpx
import base64
from typing import Optional, Any, Dict, Tuple
import re
import logging

logger = logging.getLogger(__name__)

_CFG = get_tool_config("opsconsole_get_ticket_queue")


@mcp.tool()
async def opsconsole_get_ticket_queue(
    queue_name: str,
    dispatched_date_from: Optional[str] = None,
    dispatched_date_to: Optional[str] = None,
    modified_date_from: Optional[str] = None,
    modified_date_to: Optional[str] = None,
) -> Dict[str, Any]:
    """Fetch the list of tickets in a given Ops Console queue.

    Authenticates via OAuth client credentials and retrieves ticket headers
    for the specified queue, returning key fields such as ticket ID, status,
    severity, priority, dates, and customer information.

    Date parameters accept ISO-8601 format (yyyy-MM-ddTHH:mm:ssZ, e.g.
    "2026-01-17T00:00:00Z"). All times are in GMT. Pipe-separate multiple
    values for OR logic (e.g. "2026-01-01T00:00:00Z|2026-02-01T00:00:00Z").
    When multiple parameters are provided the API applies AND logic.

    Args:
        queue_name: The name of the Ops Console queue to query. Required,
            non-empty, max 100 characters.
        dispatched_date_from: Optional. Return only tickets created on or after
            this ISO-8601 datetime.
        dispatched_date_to: Optional. Return only tickets created on or before
            this ISO-8601 datetime.
        modified_date_from: Optional. Return only tickets last modified on or
            after this ISO-8601 datetime.
        modified_date_to: Optional. Return only tickets last modified on or
            before this ISO-8601 datetime.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the request succeeded.
            - result (dict | None): Contains 'ticket_count' and 'ticket_list'
              (a list of ticket header dictionaries) when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
    """
    # ===== INPUT VALIDATION =====
    # Validate queue_name parameter
    is_valid, error_msg = validate_non_empty_string(queue_name, "queue_name")
    if not is_valid:
        logger.warning("Validation failed for queue_name: %s", error_msg)
        return create_error_response("ValidationError", error_msg)

    is_valid, error_msg = validate_string_length(queue_name, "queue_name", MAX_QUEUE_NAME_LEN)
    if not is_valid:
        logger.warning("Validation failed for queue_name: %s", error_msg)
        return create_error_response("ValidationError", error_msg)

    # Validate optional date-range parameters
    for param_name, param_value in (
        ("dispatched_date_from", dispatched_date_from),
        ("dispatched_date_to", dispatched_date_to),
        ("modified_date_from", modified_date_from),
        ("modified_date_to", modified_date_to),
    ):
        if param_value is not None:
            is_valid, error_msg = validate_iso8601_datetime(param_value, param_name)
            if not is_valid:
                logger.warning("Validation failed for %s: %s", param_name, error_msg)
                return create_error_response("ValidationError", error_msg)

    try:
        api = _CFG["api"]
        username = get_credential(api["user_secret_name"])
        password = get_credential(api["password_secret_name"])
        logger.debug("Fetched credentials successfully.")
    except Exception as e:
        logger.error("Error fetching credentials", exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "Failed to retrieve service credentials. Please try again later."}
        }

    client = get_async_http_client(timeout=api.get("timeout", 30))

    # Build Basic auth header using provided client credentials
    token_url = api["token_url"]
    try:
        basic_token = base64.b64encode(f"{username}:{password}".encode()).decode()
        logger.debug("Generated Basic auth token.")
    except Exception as e:
        logger.error("Error generating Basic auth token", exc_info=True)
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "Failed to initialize authentication credentials."},
        }

    try:
        oauth_headers = {"Authorization": f"Basic {basic_token}"}
        oauth_resp = await client.post(token_url, headers=oauth_headers, timeout=api.get("timeout", 30))
        oauth_resp.raise_for_status()
        logger.debug("Successfully fetched OAuth token.")
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error("Error fetching OAuth token | status_code=%s", status_code, exc_info=True)
        # 401/403 indicates invalid credentials; all other failures are treated as connection errors
        if status_code in (401, 403):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while requesting an access token. Please check your credentials."},
            }
        if isinstance(e, httpx.RequestError):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "ConnectionError", "message": "A network error occurred while requesting an access token. Please try again later."},
            }
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "The authentication service returned an unexpected response. Please try again later."},
        }

    try:
        oauth_json = oauth_resp.json()
        access_token = oauth_json.get("access_token")
        if not access_token:
            logger.error("access_token not found in OAuth response")
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed: access token was not returned by the service."},
            }
    except ValueError:
        logger.error("Invalid JSON in OAuth response", exc_info=True)
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "QueryError", "message": "The authentication service returned an invalid response. Please try again later."},
        }
    
    try:
        api_endpoint = api["ticket_header_url"]

        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_token}"
        }

        params = {"queueName": queue_name}
        if dispatched_date_from is not None:
            params["dispatchedDateFrom"] = dispatched_date_from
        if dispatched_date_to is not None:
            params["dispatchedDateTo"] = dispatched_date_to
        if modified_date_from is not None:
            params["modifiedDateFrom"] = modified_date_from
        if modified_date_to is not None:
            params["modifiedDateTo"] = modified_date_to
        logger.debug("Querying ticket headers with params: %s", list(params.keys()))

        response = await client.get(api_endpoint, params=params, headers=headers, timeout=api.get("timeout", 30))
        response.raise_for_status()
        resp_json = response.json()

        result_dict = dict()
        result_dict["ticket_count"] = resp_json.get("matchedCount", None)
        result_dict["ticket_list"] = list()

        required_ticket_fields = ["ticketId", "caseType", "subType", "sourceSystem", "subTypeDetail", "severity", "status", "queueName", "priority", "businessGroup", "dispatchedDate", "assignedDate", "createDate", "commitDate", "modifiedDate", "lastExternalNoteDate", "priority", "escalation", "originator", "owner", "customer"]
        for ticket in resp_json.get("ticketList", []):
            ticket_record = dict()
            for field in required_ticket_fields:
                ticket_record[field] = ticket.get(field, None)
            result_dict["ticket_list"].append(ticket_record)

        logger.info(f"Successfully fetched ticket list for queue: {queue_name}")
        logger.debug(f"Successfully fetched ticket list: {result_dict['ticket_list']}")
        await client.aclose()
        return {"success": True, "result": result_dict, "error": None}

    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error(f"Error fetching ticket list | status_code={status_code} | error={type(e).__name__}")
        # 401/403 indicates an authentication problem; all other failures are treated as connection errors
        if status_code in (401, 403):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while accessing the API. Please check your credentials."},
            }
        if isinstance(e, httpx.RequestError):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "ConnectionError", "message": "A network error occurred while connecting to the API. Please try again later."},
            }
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "The API returned an unexpected response. Please try again later."},
        }


tool = opsconsole_get_ticket_queue
