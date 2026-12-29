import os, logging
from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.common_utils import get_async_http_client
from src.utils.validation_helpers import (
    validate_ticket_id,
    create_error_response
)
import httpx
from httpx_ntlm import HttpNtlmAuth
import base64
from typing import Optional, Any, Dict, Tuple
from bs4 import BeautifulSoup
from src.utils.credentials import get_service_credentials, refresh_service_credentials, get_credential

logger = logging.getLogger(__name__)

_CFG = get_tool_config("opsconsole_get_ticket_details")

# Parameters specification for the tool
PARAMETERS_SPEC = [{"name": "ticket_id", "type": "string", "description": "Ticket ID"}]

async def extract_loa_html(attachments: list, client: httpx.AsyncClient) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    """Extract the LOA document URL and its third HTML table from ticket attachments.

    Iterates over the provided attachments list looking for a document named
    "LOA".  If found, fetches the HTML content via NTLM-authenticated HTTP and
    parses the third ``<table>`` element from the response.

    Args:
        attachments: A list of attachment dictionaries, each expected to have
            'documentName' and 'path' keys.

    Returns:
        A tuple of (loa_url, loa_html_table, error_message).  All are None when no LOA
        attachment exists or the fetch/parse fails.
    """
    
    for attachment in attachments:
        if attachment.get("documentName") == "LOA":
            url = attachment.get("path")
            url_updated = None
            if url:
                try:
                    # Connect via the resolvable FQDN but keep the original short
                    # hostname in the Host header; the server routes by Host.
                    host_override = None
                    if url.startswith(("http://orion/", "https://orion/")):
                        url_updated = url.replace("://orion/", "://orion.corp.intranet/", 1)
                        host_override = "orion"
                    elif url.startswith(("http://oriontest/", "https://oriontest/")):
                        url_updated = url.replace("://oriontest/", "://oriontest.corp.intranet/", 1)
                        host_override = "oriontest"
                    else:
                        url_updated = url
                    headers = {"Host": host_override} if host_override else None
                    logger.debug(f"Fetching LOA document | url={url_updated}")
                    service_username, service_password = await get_service_credentials()
                    ntlm_auth = HttpNtlmAuth(service_username, service_password)
                    response = await client.get(url_updated, auth=ntlm_auth, headers=headers, timeout=30)
                    response.raise_for_status()
                    soup = BeautifulSoup(response.text, "html.parser")
                    tables = soup.find_all("table")
                    if len(tables) >= 3:
                        logger.debug(f"LOA document retrieved and parsed | tables_found={len(tables)}")
                        return url, str(tables[2]), None
                    logger.warning(f"LOA document retrieved but fewer than 3 tables found | tables_found={len(tables)}")
                    return url, None, None
                except (httpx.RequestError, httpx.HTTPStatusError) as e:
                    logger.error(f"Failed to retrieve LOA document | url={url} | error={e}", exc_info=True)
                    await refresh_service_credentials()
                    return url, None, str(e)
                except Exception as e:
                    logger.error(f"Unexpected error while processing LOA document | url={url} | error={e}", exc_info=True)
                    return url, None, str(e)
    logger.debug("No LOA attachment found")
    return None, None, None

@mcp.tool()
async def opsconsole_get_ticket_details(
    ticket_id: str
) -> Dict[str, Any]:
    """Fetch comprehensive ticket details from the Ops Console API.

    Authenticates via OAuth client credentials and retrieves ticket information
    including customer details, contacts, notes, attachments, and additional
    case attributes.  Also extracts LOA (Letter of Authorization) HTML content
    from attachments when available.

    Args:
        ticket_id: The numeric ticket ID to look up.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the request succeeded.
            - result (dict | None): Ticket data including loa_url and loa_html
              when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
              Possible error types: ValidationError, ConnectionError, QueryError,
              AuthenticationError.
    """

    try:
        api = _CFG["api"]
        username = get_credential(api["user_secret_name"])
        password = get_credential(api["password_secret_name"])

        logger.info(f"opsconsole tool invoked | ticket_id={ticket_id}")

        # Validate ticket_id using centralized helper
        is_valid, error_msg = validate_ticket_id(ticket_id)
        if not is_valid:
            logger.warning(f"Input validation failed: {error_msg}")
            return create_error_response("ValidationError", error_msg)
        
        # Clean the ticket_id (strip whitespace)
        ticket_id_clean = ticket_id.strip()
    except Exception as e:
        logger.error(f"Unexpected error during validation: {e}", exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "ValidationError", "message": "An unexpected error occurred during validation. Please check your inputs and try again."}
        }

    logger.info(f"Input validation passed | ticket_id={ticket_id_clean}")

    client = get_async_http_client(timeout=api.get("timeout", 30))

    # Build Basic auth header using provided client credentials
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
        logger.info("Requesting OAuth token")
        oauth_headers = {"Authorization": f"Basic {basic_token}"}
        oauth_resp = await client.post(token_url, headers=oauth_headers, timeout=api.get("timeout", 30))
        oauth_resp.raise_for_status()
        logger.info("OAuth token obtained successfully")
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error("OAuth token request failed | status_code=%s", status_code, exc_info=True)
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
            logger.error("OAuth response did not contain an access_token")
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed: access token was not returned by the service."},
            }
        logger.debug("access_token extracted from OAuth response")
    except ValueError:
        logger.error("OAuth response is not valid JSON", exc_info=True)
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "QueryError", "message": "The authentication service returned an invalid response. Please try again later."},
        }
    
    try:
        api_endpoint = api["ticket_url"].format(ticket_id=ticket_id_clean)

        logger.info(f"Fetching ticket details from Ops Console API | ticket_id={ticket_id_clean}")
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_token}"
        }
        response = await client.get(api_endpoint, headers=headers, timeout=api.get("timeout", 30))
        response.raise_for_status()
        resp_json = response.json()
        logger.info(f"Ticket details retrieved successfully | ticket_id={ticket_id_clean}")

        result_dict = {}
        required_fields = ["ticketId", "title", "caseType", "subType", "sourceSystem", "subTypeDetail", "severity", "owner", "status", "wipBin", "queueName", "dispatchedDate", "assignedDate", "priority", "escalation", "businessGroup", "createDate", "commitDate", "modifiedDate", "lastUpdatedDate", "customer", "service", "primaryContact", "secondaryContact", "notes", "attachments", "additionalCaseAttributes"]
        for field in required_fields:
            result_dict[field] = resp_json.get(field, None)
        logger.debug(f"Extracted {len(required_fields)} fields from ticket response")

        result_dict["loa_url"], result_dict["loa_html"], loa_error = await extract_loa_html(result_dict["attachments"] or [], client)
        if loa_error:
            result_dict["loa_extraction_error"] = loa_error
            logger.error(f"Failed to extract LOA | ticket_id={ticket_id_clean} | error={loa_error}")
        logger.debug(f"LOA extraction complete | loa_url={result_dict['loa_url']} | loa_html_present={result_dict['loa_html'] is not None} | loa_error={loa_error}")

        logger.info(f"opsconsole tool completed successfully | ticket_id={ticket_id_clean}")
        await client.aclose()
        return {"success": True, "result": result_dict, "error": None}

    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error(f"API request failed | ticket_id={ticket_id_clean} | status_code={status_code} | error={type(e).__name__}", exc_info=True)
        # 401/403 indicates an authentication problem; all other failures are treated as connection errors
        if status_code in (401, 403):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while accessing the API. Please check your credentials."},
            }
        elif status_code == 404:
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


tool = opsconsole_get_ticket_details