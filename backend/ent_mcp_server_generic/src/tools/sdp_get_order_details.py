import html
import logging
import base64
import xml.etree.ElementTree as ET
from typing import Any, Dict

import httpx

from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.common_utils import get_async_http_client
from src.utils.validation_helpers import (
    validate_non_empty_string,
    validate_string_length,
    validate_string_format,
    create_error_response,
    PATTERN_DIGITS_ONLY,
    MAX_ORDER_ID_LEN
)

logger = logging.getLogger(__name__)

_CFG = get_tool_config("sdp_get_order_details")


@mcp.tool()
async def sdp_get_order_details(
    request_id: str,
) -> Dict[str, Any]:
    """Retrieve sales order XML from the SDP SOAP endpoint.

    Authenticates via OAuth client credentials and sends a SOAP
    getSalesOrderXML request to the SDP API for the specified order ID.

    Args:
        request_id: The request ID for tracking purposes.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the SOAP request succeeded.
            - result (str | None): The raw SOAP XML response text on success.
            - error (dict | None): Contains 'type', 'message', and optionally
              'status_code' and 'raw' on failure.
    """
    # Input validation
    is_valid, error_msg = validate_non_empty_string(request_id, "request_id")
    if not is_valid:
        return create_error_response("ValidationError", error_msg)
    
    is_valid, error_msg = validate_string_length(request_id, "request_id", MAX_ORDER_ID_LEN)
    if not is_valid:
        return create_error_response("ValidationError", error_msg)
    
    is_valid, error_msg = validate_string_format(
        request_id,
        "request_id",
        PATTERN_DIGITS_ONLY,
        "digits only (no letters or special characters)"
    )
    if not is_valid:
        return create_error_response("ValidationError", error_msg)
    
    api = _CFG["api"]
    timeout = api.get("timeout", 30)
    logger.info(
        "sdp_get_order_details called with request_id=%r, timeout=%d",
        request_id, timeout,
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
            logger.error("access_token not found in OAuth response", exc_info=True)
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

    # Build SOAP payload
    logger.debug("Building SOAP payload for request_id=%r", request_id)
    payload = (
        '<?xml version="1.0" encoding="utf-8"?>\r\n'
        '<soap:Envelope\r\n'
        '    xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"\r\n'
        '    xmlns:soapenc="http://schemas.xmlsoap.org/soap/encoding/"\r\n'
        '    xmlns:xsd="http://www.w3.org/2001/XMLSchema"\r\n'
        '    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\r\n'
        '    <soap:Body>\r\n'
        f'        <n1:getSalesOrderXML xmlns:n1="http://www.qwest.com/XMLSchema">{request_id}</n1:getSalesOrderXML>\r\n'
        '    </soap:Body>\r\n'
        '</soap:Envelope>'
    )

    headers = {
        "SOAPaction": "getSalesOrderXML",
        "Content-Type": "text/xml;charset=utf-8",
        "Authorization": f"Bearer {access_token}",
        "callingApplicationKey": api.get("calling_application_key", ""),
    }

    logger.info("Sending SOAP request to %s (payload_length=%d)", soap_url, len(payload))

    try:
        soap_resp = await client.post(soap_url, headers=headers, data=payload, timeout=timeout)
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
        # Unescape HTML-encoded XML and extract CoreSalesOrderId
        unescaped = html.unescape(soap_resp.text)
        core_sales_order_id = None
        try:
            root = ET.fromstring(unescaped)
            ns = {"n1": "http://www.qwest.com/XMLSchema"}
            # Search anywhere in the tree for CoreSalesOrderId
            elem = root.find(".//{http://www.qwest.com/XMLSchema}CoreSalesOrderId")
            if elem is None:
                # Try without namespace
                elem = root.find(".//CoreSalesOrderId")
            core_sales_order_id = elem.text.strip() if elem is not None and elem.text else None
            logger.info("Extracted CoreSalesOrderId: %s", core_sales_order_id)
        except ET.ParseError as e:
            logger.warning("Failed to parse XML response: %s", e)
        await client.aclose()
        return {"success": True, "result": core_sales_order_id, "error": None}
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = None
        if isinstance(e, httpx.HTTPStatusError) and e.response is not None:
            status_code = e.response.status_code
            try:
                raw = e.response.text
                logger.debug("SOAP error response body (first 1000 chars): %s", raw[:1000])
            except Exception:
                pass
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


tool = sdp_get_order_details
