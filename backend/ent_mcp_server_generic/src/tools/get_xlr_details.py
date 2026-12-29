"""MCP tool: get_xlr_details

Validates whether ECCKT details exist for a given list of Service IDs (PIID) by:
1. Querying the Path API with each Service ID (PIID) to obtain the pathName.
2. Querying the Path Layout Report API with that pathName to locate channelPathEcckt.

Batch processing: accepts list of service IDs, processes all IDs with a single
OAuth token, returning per-ID results and summary.
"""

import asyncio
import base64
import logging
import urllib.parse
from typing import Any, Dict, List

import httpx

from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.common_utils import get_async_http_client
from src.utils.credentials import get_credential, get_service_credentials
from src.utils.validation_helpers import (
    create_error_response,
    validate_service_id_list,
)

logger = logging.getLogger(__name__)

_CFG = get_tool_config("get_xlr_details")

async def _process_single_service_id(
    service_id: str,
    client: httpx.AsyncClient,
    access_token: str,
    service_account_username: str,
    timeout: int,
) -> Dict[str, Any]:
    """
    Process a single service ID: query Path API, Path Layout Report API, and Pro Channels API.

    Args:
        service_id: Single validated numeric service ID (string) to process
        client: Async HTTP client
        access_token: OAuth access token
        service_account_username: Service account username for X-Username header
        timeout: Request timeout

    Returns:
        Result dict with structure:
        - On success: {"service_id": "...", "path_name": "...", "channelPathEcckt": "...", "pro_channels": [...] or None}
        - On failure: {"service_id": "...", "success": False, "error": {"type": "...", "message": "..."}}
    """
    api = _CFG["api"]
    auth_headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {access_token}",
    }

    try:
        # Query Path API
        path_params = urllib.parse.urlencode(
            {"includeDisconnectedPathsSearch": "true", api["param_name"]: service_id}
        )
        path_url = f"{api['path_api_url']}?{path_params}"
        logger.debug("Calling Path API | url=%s | service_id=%s", path_url, service_id)
        path_resp = await client.get(path_url, headers=auth_headers, timeout=timeout)
        path_resp.raise_for_status()
        logger.debug("Path API succeeded (HTTP %s) | service_id=%s", path_resp.status_code, service_id)

        path_data = path_resp.json() if path_resp.content else {}
        if isinstance(path_data, dict) and "paths" in path_data:
            path_data = path_data["paths"]
        if isinstance(path_data, list):
            path_data = path_data[0] if path_data else {}
        path_name = str(path_data.get("pathName", "")).strip() if isinstance(path_data, dict) else ""

        if not path_name:
            logger.debug("pathName not found in Path API response | service_id=%s", service_id)
            return {
                "service_id": service_id,
                "path_name": None,
                "channelPathEcckt": None,
                "pro_channels": None,
            }

        logger.debug("pathName extracted | path_name=%s | service_id=%s", path_name, service_id)

    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error(f"Path API request failed | service_id={service_id} | status_code={status_code} | error={type(e).__name__}", exc_info=True)
        
        if status_code in (401, 403):
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while accessing the API."},
            }
        elif status_code == 404:
            # 404 on Path API is treated as "path not found" - not an error
            return {
                "service_id": service_id,
                "path_name": None,
                "channelPathEcckt": None,
                "pro_channels": None,
            }
        if isinstance(e, httpx.RequestError):
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "ConnectionError", "message": "A network error occurred while connecting to the API."},
            }
        return {
            "service_id": service_id,
            "success": False,
            "error": {"type": "ConnectionError", "message": "The API returned an unexpected response."},
        }

    try:
        # Query Path Layout Report API
        layout_params = urllib.parse.urlencode({"pathName": path_name})
        layout_url = f"{api['path_layout_report_url']}?{layout_params}"
        logger.debug("Calling Path Layout Report API | url=%s | path_name=%s", layout_url, path_name)
        layout_resp = await client.get(layout_url, headers=auth_headers, timeout=timeout)
        layout_resp.raise_for_status()
        logger.debug("Path Layout Report API succeeded (HTTP %s) | path_name=%s", layout_resp.status_code, path_name)

        layout_data = layout_resp.json()

        ecckts: List[str] = []
        elements = layout_data.get("elements") if isinstance(layout_data, dict) else None
        if isinstance(elements, list):
            for element in elements:
                if not isinstance(element, dict):
                    continue
                ecckt = str(element.get("channelPathEcckt") or "").strip()
                if ecckt and ecckt not in ecckts:
                    ecckts.append(ecckt)
        channel_path_ecckt = ", ".join(ecckts) if ecckts else None

    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error(f"Layout API request failed | service_id={service_id} | status_code={status_code} | error={type(e).__name__}", exc_info=True)
        
        if status_code in (401, 403):
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while accessing the API."},
            }
        if isinstance(e, httpx.RequestError):
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "ConnectionError", "message": "A network error occurred while connecting to the API."},
            }
        return {
            "service_id": service_id,
            "success": False,
            "error": {"type": "ConnectionError", "message": "The API returned an unexpected response."},
        }

    try:
        # Query Pro Channels API
        pro_channels_params = urllib.parse.urlencode({"pathName": path_name})
        pro_channels_url = f"{api['pro_channels_url']}?{pro_channels_params}"
        pro_headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_token}",
            "X-Username": service_account_username,
        }
        logger.debug("Calling Pro Channels API | url=%s | path_name=%s", pro_channels_url, path_name)
        pro_resp = await client.get(pro_channels_url, headers=pro_headers, timeout=timeout)
        pro_resp.raise_for_status()
        logger.debug("Pro Channels API succeeded (HTTP %s) | path_name=%s", pro_resp.status_code, path_name)

        # Parse JSON response and validate structure
        try:
            pro_data = pro_resp.json()
        except ValueError as json_err:
            logger.error(f"Pro Channels API returned invalid JSON | service_id={service_id} | error={json_err}", exc_info=True)
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "ParseError", "message": "API returned invalid JSON response."},
            }
        
        # Validate that pro_data is a dict before calling .get()
        if not isinstance(pro_data, dict):
            logger.error(f"Pro Channels API response is not a JSON object | service_id={service_id} | type={type(pro_data).__name__}", exc_info=False)
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "ParseError", "message": "API response is not a valid JSON object."},
            }
        
        channels = pro_data.get("channels", [])
        
        # Filter channels: only include those with status = "Consumed" and project required fields
        required_fields = ["channelName", "parentPathName", "bandwidth", "status"]
        filtered_channels = []
        if isinstance(channels, list):
            for channel in channels:
                if isinstance(channel, dict) and channel.get("status") == "Consumed":
                    filtered_channel = {field: channel.get(field) for field in required_fields}
                    filtered_channels.append(filtered_channel)
        
        pro_channels = filtered_channels if filtered_channels else None

    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error(f"Pro Channels API request failed | service_id={service_id} | status_code={status_code} | error={type(e).__name__}", exc_info=True)
        
        if status_code in (401, 403):
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while accessing the API."},
            }
        if isinstance(e, httpx.RequestError):
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "ConnectionError", "message": "A network error occurred while connecting to the API."},
            }
        return {
            "service_id": service_id,
            "success": False,
            "error": {"type": "ConnectionError", "message": "The API returned an unexpected response."},
        }

    return {
        "service_id": service_id,
        "path_name": path_name,
        "channelPathEcckt": channel_path_ecckt,
        "pro_channels": pro_channels,
    }


@mcp.tool()
async def get_xlr_details(
    service_ids: List[str],
) -> Dict[str, Any]:
    """Validate whether ECCKT details exist for given Service ID(s) (PIID).

    For each Service ID, calls the Path API to retrieve the pathName, then calls
    the Path Layout Report API to check whether a channelPathEcckt value is present.

    Batch processing: Obtains a single OAuth token and processes all IDs sequentially.
    Returns per-ID results and summary counts.

    Args:
        service_ids: List of Service IDs. Each may be a numeric string
            (e.g. "687608") or an ECCKT/circuit-style ID
            (e.g. "BDSS3485,00/VLXX/687608/LVLC"). Maximum 100 IDs per request.

    Returns:
        A dictionary with the following structure:

        On success (batch or single):
            ``{"success": True, "result": [
                {"service_id": "ID-1", "path_name": "...", "channelPathEcckt": "...", "pro_channels": [...]},
                {"service_id": "ID-2", "path_name": null, "channelPathEcckt": null, "pro_channels": null}
            ], "error": None, "summary": {"total": 2, "succeeded": 1, "failed": 1}}``

        Per-result error structure (when single service fails):
            ``{"service_id": "ID-X", "success": False, "error": {"type": "...", "message": "..."}}``

        On validation failure:
            ``{"success": False, "result": None, "error": {"type": "ValidationError", "message": "..."}, "error": None}``

        Error types: ValidationError, AuthenticationError, ConnectionError, QueryError.
    """
    api = _CFG["api"]

    # ===== INPUT VALIDATION =====
    try:
        is_valid, error_msg, service_ids_list = validate_service_id_list(service_ids, "service_ids", max_size=100)
        if not is_valid:
            logger.warning("Validation failed: %s", error_msg)
            return create_error_response("ValidationError", error_msg)

        logger.info("get_xlr_details invoked | count=%d | ids=%s", len(service_ids_list), service_ids_list)
    except Exception as e:
        logger.error("Unexpected error during validation: %s", e, exc_info=True)
        return create_error_response("ValidationError", "An unexpected error occurred during validation.")

    # ===== OBTAIN CREDENTIALS & CLIENT =====
    try:
        client_id = get_credential(api["user_secret_name"])
        client_secret = get_credential(api["password_secret_name"])
        service_account_username, _ = await get_service_credentials()
    except Exception as e:
        logger.error("Failed to obtain credentials: %s", e, exc_info=True)
        return create_error_response("ConnectionError", "Failed to obtain authentication credentials.")

    timeout = api.get("timeout", 30)
    client = get_async_http_client(timeout=timeout)

    # ===== REQUEST OAUTH TOKEN =====
    token_url = api["token_url"]
    access_token = None
    
    try:
        basic_token = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    except Exception as e:
        logger.error("Failed to build Basic auth token: %s", e)
        await client.aclose()
        return create_error_response("ConnectionError", "Failed to initialize authentication credentials.")

    try:
        logger.info("Requesting OAuth token")
        oauth_resp = await client.post(
            token_url,
            headers={"Authorization": f"Basic {basic_token}"},
            timeout=timeout,
        )
        oauth_resp.raise_for_status()
        logger.info("OAuth token obtained successfully")
        
        oauth_json = oauth_resp.json()
        access_token = oauth_json.get("access_token")
        if not access_token:
            logger.error("OAuth response did not contain an access_token")
            await client.aclose()
            return create_error_response("AuthenticationError", "Authentication failed: access token was not returned by the service.")
        logger.debug("access_token extracted from OAuth response")
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error("OAuth token request failed | status_code=%s", status_code, exc_info=True)
        await client.aclose()
        
        if status_code in (401, 403):
            return create_error_response("AuthenticationError", "Authentication failed while requesting an access token.")
        if isinstance(e, httpx.RequestError):
            return create_error_response("ConnectionError", "A network error occurred while requesting an access token.")
        return create_error_response("ConnectionError", "The authentication service returned an unexpected response.")
    except ValueError:
        logger.error("OAuth response is not valid JSON", exc_info=True)
        await client.aclose()
        return create_error_response("QueryError", "The authentication service returned an invalid response.")

    # ===== PROCESS EACH SERVICE ID =====
    results = []
    succeeded = 0
    failed = 0

    for service_id in service_ids_list:
        result = await _process_single_service_id(service_id, client, access_token, service_account_username, timeout)
        results.append(result)
        
        if result.get("success") is False:
            failed += 1
            logger.warning("Service ID processing failed | service_id=%s | error=%s", service_id, result.get("error", {}).get("type"))
        else:
            succeeded += 1
            logger.debug("Service ID processed successfully | service_id=%s", service_id)

    await client.aclose()

    logger.info("get_xlr_details completed | total=%d | succeeded=%d | failed=%d", len(results), succeeded, failed)
    
    return {
        "success": True,
        "result": results,
        "error": None,
        "summary": {
            "total": len(results),
            "succeeded": succeeded,
            "failed": failed,
        }
    }


tool = get_xlr_details

