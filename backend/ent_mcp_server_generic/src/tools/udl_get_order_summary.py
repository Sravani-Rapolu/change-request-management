import logging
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
import httpx
import base64
from typing import Any, Dict
logger = logging.getLogger(__name__)

_CFG = get_tool_config("udl_get_order_summary")


def _first_non_empty(*values: Any) -> str:
    """Return the first non-empty value as a string, otherwise an empty string."""
    for value in values:
        if value is None:
            continue
        if isinstance(value, str):
            if value.strip():
                return value.strip()
            continue
        if isinstance(value, (int, float)):
            return str(value)
        if value:
            return str(value)
    return ""


def normalize_contacts(raw_contacts: Any) -> list:
    """Normalize UDL contacts into the expected contact payload format."""
    if not isinstance(raw_contacts, list):
        return []

    normalized = []
    for contact in raw_contacts:
        if not isinstance(contact, dict):
            continue

        role_names = contact.get("roleName")
        if role_names is None:
            role_names = contact.get("roles")
        if role_names is None:
            role_names = contact.get("role")

        if isinstance(role_names, list):
            roles = [str(role).strip() for role in role_names if str(role).strip()]
        elif isinstance(role_names, str) and role_names:
            roles = [role.strip() for role in role_names.split(",") if role.strip()]
        else:
            roles = []

        is_main_customer = "Main Customer" in roles
        if len(roles) > 1:
            role = roles
        elif len(roles) == 1:
            role = roles[0]
        else:
            role = ""
        email = contact.get("emailAddress") or ""
        attributes = contact.get("attributes") if isinstance(contact.get("attributes"), dict) else {}

        normalized_contact = {
            "contactId": str(attributes.get("srcContactId") or ""),
            "firstName": contact.get("firstName") or "",
            "lastName": contact.get("lastName") or "",
            "email": email,
            "timeZoneOffset": contact.get("timezone") or "",
            "phone": contact.get("primaryPhone") or "",
            "cellPhone": contact.get("mobilePhone") or "",
            "notifPreference": [],
            "IsEmployee": True,
            "role": role,
            "methods": (
                [{
                    "type": "EMAIL",
                    "subType": "TO" if is_main_customer else "CC",
                    "address": email,
                }]
                if email
                else []
            ),
        }

        normalized.append(normalized_contact)

    return normalized


def extract_order_summary_data(data: Any) -> Dict[str, Any]:
    """Extract normalized order summary data from the response payload.

    Args:
        data: The source data (dictionary or list). If list, extracts from the first element.

    Returns:
        A dictionary containing normalized order summary fields used by this tool.
    """
    # Handle envelope payloads like {"result": [...]}
    if isinstance(data, dict) and isinstance(data.get("result"), (list, dict)):
        data = data["result"]

    # Handle case where response is a list - extract from first element
    if isinstance(data, list):
        data = data[0] if data else {}

    # Handle payloads where required fields are under "serviceOrder"
    if isinstance(data, dict) and isinstance(data.get("serviceOrder"), dict):
        data = data["serviceOrder"]

    # Ensure data is a dictionary
    if not isinstance(data, dict):
        data = {}
    
    result = {}
    
    # Extract service component IDs (list fields next)
    service_component_ids = []
    if isinstance(data, dict) and "serviceComponents" in data:
        service_components = data.get("serviceComponents", [])
        if isinstance(service_components, list):
            for component in service_components:
                if isinstance(component, dict) and "serviceComponentID" in component:
                    service_component_ids.append(component["serviceComponentID"])
    result["serviceComponentIds"] = service_component_ids
    
    # Extract unique products (list fields)
    products = []
    products_set = set()  # To track unique products by ID
    if isinstance(data, dict) and "serviceComponents" in data:
        service_components = data.get("serviceComponents", [])
        if isinstance(service_components, list):
            for component in service_components:
                if isinstance(component, dict) and "product" in component:
                    product = component["product"]
                    if isinstance(product, dict):
                        product_id = product.get("productID")
                        
                        # Avoid duplicates by tracking unique product IDs
                        if product_id and product_id not in products_set:
                            products_set.add(product_id)
                            # Include all fields from the product object
                            products.append(product)
    result["products"] = products

    # Extract location details (list fields)
    location_details = []
    location_fields = [
        "addressLine1",
        "addressLine2",
        "addressLine3",
        "addressLine4",
        "addressFull",
        "cityName",
        "stateCode",
        "countryCode",
        "postalCode",
        "room",
        "floor",
        "suite",
        "serviceLocationId",
    ]
    if isinstance(data, dict) and isinstance(data.get("locations"), list):
        for loc in data.get("locations", []):
            if isinstance(loc, dict):
                location_details.append({field: loc.get(field) for field in location_fields})
    result["locationDetails"] = location_details

    order = data.get("order") if isinstance(data.get("order"), dict) else {}
    result["orderNumber"] = order.get("orderNbr") or ""

    # Build normalized service component items using service order + first location details
    normalized_service_components = []
    first_location = location_details[0] if location_details else {}

    service_components = data.get("serviceComponents", []) if isinstance(data, dict) else []
    if isinstance(service_components, list):
        for component in service_components:
            if not isinstance(component, dict):
                continue

            product = component.get("product") if isinstance(component.get("product"), dict) else {}
            service_component_attributes = component.get("attributes") if isinstance(component.get("attributes"), dict) else {}

            product_name = _first_non_empty(
                product.get("productName"),
                component.get("productName"),
                component.get("name"),
            )
            product_id = _first_non_empty(
                product.get("productID"),
                product.get("productId"),
                component.get("productID"),
                component.get("productId"),
            )
            service_id = _first_non_empty(
                component.get("serviceID"),
                component.get("serviceId"),
                data.get("serviceID"),
                data.get("serviceId"),
            )
            service_order_nbr = _first_non_empty(
                component.get("serviceOrderNbr"),
                component.get("serviceOrderNumber"),
                data.get("serviceOrderNbr"),
                data.get("serviceOrderNumber"),
            )
            invoice_description = _first_non_empty(
                component.get("saseInvoiceDescription"),
                component.get("invoiceDescription"),
                service_component_attributes.get("saseInvoiceDescription"),
                service_component_attributes.get("invoiceDescription"),
            )

            normalized_service_components.append(
                {
                    "orderNbr": order.get("orderNbr") or "",
                    "serviceId": data.get("serviceID") or "",
                    "serviceOrderNbr": data.get("serviceOrderNbr") or "",
                    "serviceComponentId": component.get("serviceComponentID") or "",
                    "product": product.get("productName") or "",
                    "productId": product.get("productID") or "",
                    "productType": component.get("domain") or "",
                    "zLine1Address": first_location.get("addressLine1") or "",
                    "zLine2Address": first_location.get("addressLine2") or "",
                    "zCity": first_location.get("cityName") or "",
                    "zState": first_location.get("stateCode") or "",
                    "zPostalCode": first_location.get("postalCode") or "",
                    "zCountry": first_location.get("countryCode") or "",
                    "zRoom": first_location.get("room") or "",
                    "zFloor": first_location.get("floor") or "",
                    "quantity": "",
                    "saseInvoiceDescription": "",
                    "Service Location": "",
                    "firewall": "",
                    "sdwan": "",
                    "CPE,Primary": "",
                    "CPE,Secondary": "",
                    "serviceLevel": "",
                    "saseVendor": "",
                    "requestedDate": "",
                    "billStartDate": "",
                    "zSuit": first_location.get("suite") or "",
                }
            )

    result["serviceComponents"] = normalized_service_components
    result["items"] = normalized_service_components
    result["details"] = [{"items": normalized_service_components, "name": "services"}]

    # Normalize contacts from order.contacts into expected payload format
    result["contacts"] = normalize_contacts(order.get("contacts", []))
    
    return result

@mcp.tool()
async def udl_get_order_summary(
    service_order_nbr: str,
) -> Dict[str, Any]:
    """Retrieve order summary details from the Enterprise Data Services API.

    Authenticates via OAuth client credentials and queries the Order Summary API
    to fetch detailed information about a specific service order.

    Args:
        service_order_nbr: The service order number to look up.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the lookup succeeded.
            - orderNumber (str): UDL order number extracted from the response.
            - contacts (list): Normalized contacts list.
            - details (list): List containing a services details object with normalized items.
            - error (dict | None): Contains 'type', 'message', and additional error details on failure.
    """
    # Input validation
    is_valid, error_msg = validate_non_empty_string(service_order_nbr, "service_order_nbr")
    if not is_valid:
        return create_error_response("ValidationError", error_msg)
    
    is_valid, error_msg = validate_string_length(service_order_nbr, "service_order_nbr", MAX_ORDER_ID_LEN)
    if not is_valid:
        return create_error_response("ValidationError", error_msg)
    
    is_valid, error_msg = validate_string_format(
        service_order_nbr,
        "service_order_nbr",
        PATTERN_DIGITS_ONLY,
        "digits only (no letters or special characters)"
    )
    if not is_valid:
        return create_error_response("ValidationError", error_msg)
    
    api = _CFG["api"]
    timeout = api.get("timeout", 30)
    udl_user = api.get("udl_user")
    logger.info("udl_get_order_summary called with service_order_nbr=%s, user=%s", service_order_nbr, udl_user)

    client = get_async_http_client(timeout=timeout)

    response_body = {
        "success": False,
        "orderNumber": "",
        "contacts": [],
        "details": [],
        "error": None
    }

    username = get_credential(api["user_secret_name"])
    password = get_credential(api["password_secret_name"])

    if not username or not password:
        logger.warning("username or password credential is not set")
        response_body["error"] = {
            "type": "AuthenticationError",
            "message": "Authentication credentials not found. Please contact your administrator."
        }
        await client.aclose()
        return response_body

    token_url = api["token_url"]
    order_summary_url = api["order_summary_url"]
    logger.debug("OAuth token URL: %s", token_url)
    logger.debug("Order Summary endpoint: %s", order_summary_url)

    # Build Basic auth header using provided client credentials
    try:
        basic_token = base64.b64encode(f"{username}:{password}".encode()).decode()
        logger.debug("Basic auth token built successfully")
    except Exception as e:
        logger.error("Failed to build Basic auth token: %s: %s", type(e).__name__, e)
        response_body["error"] = {"type": "ConnectionError", "message": "Failed to initialize authentication credentials."}
        await client.aclose()
        return response_body

    oauth_headers = {"Authorization": f"Basic {basic_token}"}

    logger.info("Requesting OAuth token from %s", token_url)
    try:
        oauth_resp = await client.post(token_url, headers=oauth_headers, timeout=timeout)
        oauth_resp.raise_for_status()
        logger.info("OAuth token request succeeded (HTTP %s)", oauth_resp.status_code)
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = None
        if isinstance(e, httpx.HTTPStatusError) and e.response is not None:
            status_code = e.response.status_code
        logger.error(
            "OAuth token request failed: %s: %s | status_code=%s",
            type(e).__name__, e, status_code
        )
        # 401/403 indicates invalid credentials; all other HTTP errors are connection failures
        if status_code in (401, 403):
            response_body["error"] = {
                "type": "AuthenticationError",
                "message": "Authentication failed while requesting an access token. Please check your credentials."
            }
        elif isinstance(e, httpx.RequestError):
            response_body["error"] = {
                "type": "ConnectionError",
                "message": "A network error occurred while requesting an access token. Please try again later."
            }
        else:
            response_body["error"] = {
                "type": "ConnectionError",
                "message": "The authentication service returned an unexpected response. Please try again later."
            }
        await client.aclose()
        return response_body

    try:
        oauth_json = oauth_resp.json()
        access_token = oauth_json.get("access_token")
        if not access_token:
            logger.error("access_token missing from OAuth response.")
            response_body["error"] = {
                "type": "AuthenticationError",
                "message": "Authentication failed: access token was not returned by the service."
            }
            await client.aclose()
            return response_body
        logger.debug("access_token obtained successfully")
    except ValueError:
        logger.error("OAuth response could not be parsed as JSON", exc_info=True)
        response_body["error"] = {
            "type": "QueryError",
            "message": "The authentication service returned an invalid response. Please try again later."
        }
        await client.aclose()
        return response_body

    # Get calling application key from config
    calling_app_key = api.get("calling_app_key", "DlPbVLQoHKGVZG7y42B75xJNAoPgfQAS")
    
    # Prepare headers for Order Summary API request
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
        "callingApplicationKey": calling_app_key
    }

    # Prepare form-encoded data
    form_data = {
        "user": udl_user,
        "q": f"serviceOrderNbr:{service_order_nbr}"
    }

    logger.info("Querying Order Summary API for serviceOrderNbr=%s, user=%s", service_order_nbr, udl_user)
    logger.debug("URL: %s", order_summary_url)
    logger.debug("Form data: %s", form_data)
    
    try:
        resp = await client.post(
            order_summary_url,
            headers=headers,
            data=form_data,
            timeout=timeout
        )
        resp.raise_for_status()
        logger.info("Order Summary API request succeeded (HTTP %s)", resp.status_code)
        
        formatted_resp = resp.json()
        logger.debug("Order Summary API response received")

        if not formatted_resp:
            logger.warning("Empty response from Order Summary API for serviceOrderNbr=%s", service_order_nbr)
        else:
            logger.info("Order summary data retrieved successfully for serviceOrderNbr=%s", service_order_nbr)

        response_body["success"] = True
        extracted_data = extract_order_summary_data(formatted_resp)
        
        # Populate response with extracted data
        response_body["orderNumber"] = extracted_data.get("orderNumber") or ""
        response_body["contacts"] = extracted_data.get("contacts", [])
        response_body["details"] = extracted_data.get("details", [{"name": "services", "items": []}])

        logger.info("udl_get_order_summary completed successfully for serviceOrderNbr=%s", service_order_nbr)
        await client.aclose()
        return response_body
        
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = None
        if isinstance(e, httpx.HTTPStatusError) and e.response is not None:
            status_code = e.response.status_code
        logger.error(
            "Order Summary API request failed for serviceOrderNbr=%s: %s: %s | status_code=%s",
            service_order_nbr, type(e).__name__, e, status_code
        )
        # 401/403 indicates an authentication problem with the API
        if status_code in (401, 403):
            response_body["error"] = {
                "type": "AuthenticationError",
                "message": "Authentication failed while accessing the API. Please check your credentials."
            }
        elif isinstance(e, httpx.RequestError):
            response_body["error"] = {
                "type": "ConnectionError",
                "message": "A network error occurred while connecting to the API. Please try again later."
            }
        else:
            response_body["error"] = {
                "type": "ConnectionError",
                "message": "The API returned an unexpected response. Please try again later."
            }
        await client.aclose()
        return response_body

tool = udl_get_order_summary