import logging
import base64
from typing import Any, Dict

import httpx

from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.common_utils import get_async_http_client
from src.utils.credentials import get_credential
from src.utils.validation_helpers import (
    validate_ticket_id,
    create_error_response,
)

logger = logging.getLogger(__name__)

_CFG = get_tool_config("opsconsole_get_queue_name")


@mcp.tool()
async def opsconsole_get_queue_name(
    ticket_id: str,
) -> Dict[str, Any]:
    """Fetch the queue name for a ticket from the Ops Console API.

    Authenticates via OAuth client credentials and retrieves only the queue
    name associated with the given ticket ID, avoiding the overhead of
    fetching full ticket details.

    Args:
        ticket_id: The numeric ticket ID to look up.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the request succeeded.
            - result (dict | None): Contains 'ticket_id' and 'queue_name'
              when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
              Possible error types: ValidationError, ConnectionError,
              QueryError, AuthenticationError.
    """

    # ===== INPUT VALIDATION =====
    is_valid, error_msg = validate_ticket_id(ticket_id)
    if not is_valid:
        logger.warning(f"Input validation failed: {error_msg}")
        return create_error_response("ValidationError", error_msg)

    ticket_id_clean = ticket_id.strip()
    logger.info(f"opsconsole_get_queue_name invoked | ticket_id={ticket_id_clean}")

    # ===== CREDENTIALS =====
    try:
        api = _CFG["api"]
        username = get_credential(api["user_secret_name"])
        password = get_credential(api["password_secret_name"])
    except Exception as e:
        logger.error("Error fetching credentials", exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "Failed to retrieve service credentials. Please try again later."},
        }

    client = get_async_http_client(timeout=api.get("timeout", 30))

    # ===== OAUTH TOKEN =====
    token_url = api["token_url"]
    try:
        basic_token = base64.b64encode(f"{username}:{password}".encode()).decode()
    except Exception as e:
        logger.error("Failed to build Basic auth token", exc_info=True)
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
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error("OAuth token request failed | status_code=%s", status_code, exc_info=True)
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
            logger.error("OAuth response did not contain an access_token")
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed: access token was not returned by the service."},
            }
    except ValueError:
        logger.error("OAuth response is not valid JSON", exc_info=True)
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "QueryError", "message": "The authentication service returned an invalid response. Please try again later."},
        }

    # ===== FETCH QUEUE NAME =====
    try:
        api_endpoint = api["ticket_url"].format(ticket_id=ticket_id_clean)
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_token}",
        }

        logger.info(f"Fetching queue name from Ops Console API | ticket_id={ticket_id_clean}")
        response = await client.get(api_endpoint, headers=headers, timeout=api.get("timeout", 30))
        response.raise_for_status()
        resp_json = response.json()

        queue_name = resp_json.get("queueName", None)
        logger.info(f"Queue name retrieved successfully | ticket_id={ticket_id_clean} | queue_name={queue_name}")

        await client.aclose()
        return {
            "success": True,
            "result": {"ticket_id": ticket_id_clean, "queue_name": queue_name},
            "error": None,
        }

    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error(f"API request failed | ticket_id={ticket_id_clean} | status_code={status_code} | error={type(e).__name__}", exc_info=True)
        if status_code in (401, 403):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while accessing the API. Please check your credentials."},
            }
        if status_code == 404:
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "QueryError", "message": f"Ticket ID {ticket_id_clean} not found in Ops Console."},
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


tool = opsconsole_get_queue_name
