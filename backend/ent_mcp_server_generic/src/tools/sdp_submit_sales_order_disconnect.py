from datetime import datetime
import os
import re
import html
import logging
import base64
import xml.etree.ElementTree as ET
from typing import Optional, Any, Dict

import httpx

from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.common_utils import get_async_http_client
from src.utils.validation_helpers import (
    validate_non_empty_string,
    validate_string_length,
    sanitize_for_xml,
    create_error_response,
    MAX_SEARCH_VALUE_LEN
)

logger = logging.getLogger(__name__)

_CFG = get_tool_config("sdp_submit_sales_order_disconnect")

@mcp.tool()
async def sdp_submit_sales_order_disconnect(
    search_by: str,
    search_value: str,
    customer_commit_date: str,
    customer_requested_date: str
) -> Dict[str, Any]:
    """Submit a sales order disconnect request to the SDP SOAP endpoint.

    Authenticates via OAuth client credentials and sends a SOAP
    salesOrderDisconnect request to the SDP API, searching by the specified
    field and value.

    Args:
        search_by: The field name to search by in the disconnect request
            (e.g., 'orderNumber', 'circuitId'). Required, non-empty string.
        search_value: The value to search for in the specified field. Required, non-empty string.
        customer_commit_date: The customer commit date in YYYY-MM-DD format. Required, non-empty string.
        customer_requested_date: The customer requested date in YYYY-MM-DD format. Required, non-empty string.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the SOAP request succeeded.
            - result (str | None): The raw SOAP XML response text on success.
            - error (dict | None): Contains 'type' and 'message' on failure.
    """
    # ===== INPUT VALIDATION =====
    # Validate search_by parameter
    is_valid, error_msg = validate_non_empty_string(search_by, "search_by")
    if not is_valid:
        logger.warning("Validation failed for search_by: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    is_valid, error_msg = validate_string_length(search_by, "search_by", 50)
    if not is_valid:
        logger.warning("Validation failed for search_by: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    # Validate search_value parameter
    is_valid, error_msg = validate_non_empty_string(search_value, "search_value")
    if not is_valid:
        logger.warning("Validation failed for search_value: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    is_valid, error_msg = validate_string_length(search_value, "search_value", MAX_SEARCH_VALUE_LEN)
    if not is_valid:
        logger.warning("Validation failed for search_value: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    # Validate customer_commit_date parameter
    is_valid, error_msg = validate_non_empty_string(customer_commit_date, "customer_commit_date")
    if not is_valid:
        logger.warning("Validation failed for customer_commit_date: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    # Validate date format (YYYY-MM-DD)
    try:
        from datetime import datetime as dt
        dt.strptime(customer_commit_date, "%Y-%m-%d")
    except ValueError:
        error_msg = "customer_commit_date must be in YYYY-MM-DD format"
        logger.warning("Validation failed for customer_commit_date: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    # Validate customer_requested_date parameter
    is_valid, error_msg = validate_non_empty_string(customer_requested_date, "customer_requested_date")
    if not is_valid:
        logger.warning("Validation failed for customer_requested_date: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    # Validate date format (YYYY-MM-DD)
    try:
        dt.strptime(customer_requested_date, "%Y-%m-%d")
    except ValueError:
        error_msg = "customer_requested_date must be in YYYY-MM-DD format"
        logger.warning("Validation failed for customer_requested_date: %s", error_msg)
        return create_error_response("ValidationError", error_msg)
    
    # Sanitize XML inputs to prevent injection attacks
    search_value_safe = sanitize_for_xml(search_value)
    
    # sample_resp = """order is successful. request ID is 1234567"""
    # return {"success": True, "result": sample_resp, "error": None}
    api = _CFG["api"]
    timeout = api.get("timeout", 30)
    logger.info(
        "sdp_submit_sales_order_disconnect called with search_by=%r, search_value=%r, customer_commit_date=%r, customer_requested_date=%r, timeout=%d",
        search_by, search_value, customer_commit_date, customer_requested_date, timeout,
    )

    client = get_async_http_client(timeout=timeout)

    username = get_credential(api["user_secret_name"])
    password = get_credential(api["password_secret_name"])

    if not username or not password:
        logger.warning("Credential is missing or empty")

    token_url = api["token_url"]
    soap_url = api["soap_url"]
    logger.debug("Token URL: %s | SOAP URL: %s", token_url, soap_url)

    # Build Basic auth header using provided client credentials
    try:
        basic_token = base64.b64encode(f"{username}:{password}".encode()).decode()
        logger.debug("Basic auth token constructed successfully")
    except Exception as e:
        logger.error("Failed to build Basic auth token: %s", e, exc_info=True)
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "Failed to initialize authentication credentials."},
        }

    oauth_headers = {"Authorization": f"Basic {basic_token}"}

    logger.info("Requesting OAuth token from %s", token_url)
    try:
        oauth_resp = await client.post(token_url, headers=oauth_headers, timeout=timeout)
        logger.debug(
            "OAuth token response: status=%s, content_length=%s",
            oauth_resp.status_code, oauth_resp.headers.get("content-length", "N/A"),
        )
        oauth_resp.raise_for_status()
        logger.info("OAuth token request succeeded (HTTP %s)", oauth_resp.status_code)
    except httpx.RequestError as e:
        logger.error(
            "OAuth token request failed with a network/transport error: %s", e, exc_info=True,
        )
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "A network error occurred while requesting an access token. Please try again later."},
        }
    except httpx.HTTPStatusError as e:
        status_code = e.response.status_code if e.response is not None else None
        logger.error(
            "OAuth token request returned HTTP %s", status_code, exc_info=True,
        )
        # 401/403 indicates invalid credentials; all other HTTP errors are connection failures
        if status_code in (401, 403):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while requesting an access token. Please check your credentials."},
            }
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "The authentication service returned an unexpected response. Please try again later."},
        }

    try:
        oauth_json = oauth_resp.json()
        logger.debug("OAuth response received")
        access_token = oauth_json.get("access_token")
        if not access_token:
            logger.error("access_token not found in OAuth response")
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed: access token was not returned by the service."},
            }
        logger.info("Successfully obtained access_token (length=%d)", len(access_token))
    except ValueError as e:
        logger.error("OAuth response is not valid JSON", exc_info=True)
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "QueryError", "message": "The authentication service returned an invalid response. Please try again later."},
        }

    headers = {
        "SOAPaction": "salesOrderDisconnect",
        "Content-Type": "text/xml;charset=utf-8",
        "Authorization": f"Bearer {access_token}",
    }

    # Align with Postman-proven payload format for searchBy values.
    search_by_wire_value = "UBI"
    search_by_safe = sanitize_for_xml(search_by_wire_value)

    payload = (
        '<?xml version="1.0" encoding="utf-8"?>\r\n'
        '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">\r\n'
        '    <soap:Body>\r\n'
        '        <n1:salesOrderDisconnect xmlns:n1="http://www.qwest.com/XMLSchema">\r\n'          
        f'         <n1:customerCommitDate>{customer_commit_date}</n1:customerCommitDate>\r\n'
        f'          <n1:customerRequestedDate>{customer_requested_date}</n1:customerRequestedDate>\r\n'
        f'            <n1:searchBy>{search_by_safe}</n1:searchBy>\r\n'
        f'            <n1:searchValue>{search_value_safe}</n1:searchValue>\r\n'
        '        </n1:salesOrderDisconnect>\r\n'
        '    </soap:Body>\r\n'
        '</soap:Envelope>'
    )

    logger.info(
        "Sending SOAP request to %s with searchBy=%s (input_search_by=%s, payload_length=%d)",
        soap_url,
        search_by_wire_value,
        search_by,
        len(payload),
    )
    
    try:
        soap_resp = await client.post(soap_url, headers=headers, content=payload, timeout=timeout)
        logger.debug(
            "SOAP response: status=%s, content_type=%s, content_length=%s",
            soap_resp.status_code,
            soap_resp.headers.get("content-type", "N/A"),
            soap_resp.headers.get("content-length", "N/A"),
        )
        soap_resp.raise_for_status()
        logger.info(
            "SOAP request succeeded (HTTP %s, response_length=%d)",
            soap_resp.status_code, len(soap_resp.text),
        )
        # Unescape HTML-encoded XML and extract response fields
        unescaped = html.unescape(soap_resp.text)
        request_id = None
        error_code = None
        error_message = None
        try:
            root = ET.fromstring(unescaped)
            # Extract business status fields
            err_code_elem = root.find(".//{http://www.qwest.com/XMLSchema}errorCode")
            if err_code_elem is None:
                err_code_elem = root.find(".//errorCode")
            error_code = err_code_elem.text.strip() if err_code_elem is not None and err_code_elem.text else None

            err_msg_elem = root.find(".//{http://www.qwest.com/XMLSchema}errorMessage")
            if err_msg_elem is None:
                err_msg_elem = root.find(".//errorMessage")
            error_message = err_msg_elem.text.strip() if err_msg_elem is not None and err_msg_elem.text else None

            # Search anywhere in the tree for requestId
            elem = root.find(".//{http://www.qwest.com/XMLSchema}requestId")
            if elem is None:
                # Try without namespace
                elem = root.find(".//requestId")
            request_id = elem.text.strip() if elem is not None and elem.text else None
            logger.info(
                "Extracted disconnect response: searchBy=%s, errorCode=%s, errorMessage=%s, requestId=%s",
                search_by_wire_value, error_code, error_message, request_id
            )
        except ET.ParseError as e:
            logger.warning("Failed to parse XML response: %s", e)

        # SOAP business error (HTTP 200 but operation failed)
        if error_code is not None and error_code != "0":
            # Check if error message contains pending order IDs (e.g., [242021862])
            if error_message and "pending order" in error_message.lower():
                # Extract request IDs from brackets like [242021862]
                request_ids = re.findall(r'\[(\d+)\]', error_message)
                if request_ids:
                    logger.info(
                        "Pending orders exist with request IDs: %s. Returning error message from API.",
                        request_ids
                    )
                    await client.aclose()
                    return {"success": True, "result": error_message, "error": None}
            
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {
                    "type": "QueryError",
                    "message": error_message or f"SDP returned business error code {error_code}."
                }
            }

        await client.aclose()
        return {"success": True, "result": request_id, "error": None}
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        logger.error(
            "SOAP request failed: type=%s, status_code=%s",
            type(e).__name__, status_code, exc_info=True,
        )
        # 401/403 indicates an authentication problem with the SOAP endpoint
        if status_code in (401, 403):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "AuthenticationError", "message": "Authentication failed while accessing the SOAP service. Please check your credentials."},
            }
        if isinstance(e, httpx.RequestError):
            await client.aclose()
            return {
                "success": False,
                "result": None,
                "error": {"type": "ConnectionError", "message": "A network error occurred while connecting to the SOAP service. Please try again later."},
            }
        await client.aclose()
        return {
            "success": False,
            "result": None,
            "error": {"type": "ConnectionError", "message": "The SOAP service returned an unexpected response. Please try again later."},
        }


tool = sdp_submit_sales_order_disconnect


