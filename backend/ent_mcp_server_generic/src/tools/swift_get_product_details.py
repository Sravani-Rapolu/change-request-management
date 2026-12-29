import base64
import logging
from typing import Any, Dict, List

import httpx

from src.config.tool_config_loader import get_tool_config
from src.mcp_instance import mcp
from src.utils.common_utils import get_async_http_client
from src.utils.credentials import get_credential
from src.utils.validation_helpers import (
    create_error_response,
    validate_numeric_string_list,
)

logger = logging.getLogger(__name__)

_CFG = get_tool_config("swift_get_product_details")


@mcp.tool()
async def swift_get_product_details(transaction_ids: List[str]) -> Dict[str, Any]:
    """Fetch product-package details for SWIFT ordering transactions.

    Args:
        transaction_ids: SWIFT ordering transaction identifiers (numeric strings).

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the request succeeded.
                        - result (dict | None): Product details keyed by transaction ID.
            - error (dict | None): Contains ``type`` and ``message`` on failure.
              Possible error types are ValidationError, ConnectionError,
              QueryError, and AuthenticationError.
    """
    is_valid, err, transaction_ids_clean = validate_numeric_string_list(
        transaction_ids, "transaction_ids"
    )
    if not is_valid:
        return create_error_response("ValidationError", err)
    api = _CFG["api"]

    try:
        username = get_credential(api["user_secret_name"])
        password = get_credential(api["password_secret_name"])
        basic_token = base64.b64encode(
            f"{username}:{password}".encode()
        ).decode()
    except Exception:
        logger.error("Failed to initialize SWIFT API credentials", exc_info=True)
        return create_error_response(
            "AuthenticationError",
            "Authentication credentials could not be initialized.",
        )

    client = get_async_http_client(timeout=api.get("timeout", 30))
    try:
        try:
            logger.info("Requesting OAuth token for SWIFT API")
            token_response = await client.post(
                api["token_url"],
                headers={"Authorization": f"Basic {basic_token}"},
                timeout=api.get("timeout", 30),
            )
            token_response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            status_code = exc.response.status_code
            logger.error(
                "OAuth token request failed | status_code=%s", status_code
            )
            if status_code in (401, 403):
                return create_error_response(
                    "AuthenticationError",
                    "Authentication failed while requesting an access token.",
                )
            return create_error_response(
                "ConnectionError",
                "The authentication service returned an unexpected response.",
            )
        except httpx.RequestError:
            logger.error("OAuth token request failed due to a network error", exc_info=True)
            return create_error_response(
                "ConnectionError",
                "A network error occurred while requesting an access token.",
            )

        try:
            access_token = token_response.json().get("access_token")
        except (ValueError, AttributeError):
            logger.error("OAuth service returned an invalid response", exc_info=True)
            return create_error_response(
                "QueryError",
                "The authentication service returned an invalid response.",
            )

        if not access_token:
            logger.error("OAuth response did not contain an access token")
            return create_error_response(
                "AuthenticationError",
                "Authentication failed because no access token was returned.",
            )

        result = {}
        product_fields = (
            "productInstanceId",
            "transactionId",
            "productPackageId",
            "productName",
            "isParentProduct",
        )
        related_product_fields = (
            "relatedProductInstanceId",
            "relatedProductName",
        )
        for transaction_id_clean in transaction_ids_clean:
            product_package_url = api["product_package_url"].format(
                transaction_id=transaction_id_clean
            )
            try:
                logger.info(
                    "Fetching SWIFT product details | transaction_id=%s",
                    transaction_id_clean,
                )
                response = await client.get(
                    product_package_url,
                    headers={
                        "Accept": "application/json",
                        "Authorization": f"Bearer {access_token}",
                    },
                    params={api["api_key_param"]: username},
                    timeout=api.get("timeout", 30),
                )
                response.raise_for_status()
            except httpx.HTTPStatusError as exc:
                status_code = exc.response.status_code
                logger.error(
                    "SWIFT API request failed | transaction_id=%s | status_code=%s",
                    transaction_id_clean,
                    status_code,
                )
                if status_code in (401, 403):
                    return create_error_response(
                        "AuthenticationError",
                        "Authentication failed while accessing the SWIFT API.",
                    )
                if status_code == 404:
                    return create_error_response(
                        "QueryError",
                        f"Transaction ID {transaction_id_clean} was not found.",
                    )
                return create_error_response(
                    "QueryError",
                    "The SWIFT API returned an unexpected response.",
                )
            except httpx.RequestError:
                logger.error(
                    "SWIFT API network error | transaction_id=%s",
                    transaction_id_clean,
                    exc_info=True,
                )
                return create_error_response(
                    "ConnectionError",
                    "A network error occurred while connecting to the SWIFT API.",
                )

            try:
                product_packages = response.json()
            except ValueError:
                logger.error(
                    "SWIFT API returned invalid JSON | transaction_id=%s",
                    transaction_id_clean,
                    exc_info=True,
                )
                return create_error_response(
                    "QueryError",
                    "The SWIFT API returned an invalid response.",
                )

            if isinstance(product_packages, dict):
                product_packages = [product_packages]
            if not isinstance(product_packages, list) or not all(
                isinstance(package, dict) for package in product_packages
            ):
                logger.error(
                    "SWIFT API returned an unexpected payload | transaction_id=%s",
                    transaction_id_clean,
                )
                return create_error_response(
                    "QueryError",
                    "The SWIFT API returned an invalid response.",
                )

            transaction_result = {"products": [], "relatedProducts": [], "kenanBanDetails": []}
            for package in product_packages:
                products = package.get("products") or []
                related_products = package.get("relatedProducts") or []
                if (
                    not isinstance(products, list)
                    or not all(isinstance(product, dict) for product in products)
                    or not isinstance(related_products, list)
                    or not all(
                        isinstance(related_product, dict)
                        for related_product in related_products
                    )
                ):
                    logger.error(
                        "SWIFT API returned invalid product collections | transaction_id=%s",
                        transaction_id_clean,
                    )
                    return create_error_response(
                        "QueryError",
                        "The SWIFT API returned an invalid response.",
                    )
                transaction_result["products"].extend(
                    {field: product.get(field) for field in product_fields}
                    for product in products
                )
                transaction_result["relatedProducts"].extend(
                    {
                        field: related_product.get(field)
                        for field in related_product_fields
                    }
                    for related_product in related_products
                )
                
                # Extract Kenan_BAN from product properties
                product_package_id = package.get("productPackageId")
                if product_package_id is not None:
                    product_package_id_str = str(product_package_id)
                    for product in products:
                        product_properties = product.get("productProperties") or []
                        if isinstance(product_properties, list):
                            for prop in product_properties:
                                if isinstance(prop, dict) and prop.get("propertyName") == "Kenan_BAN":
                                    kenan_ban_value = prop.get("propertyValue")
                                    if kenan_ban_value is None:
                                        kenan_ban_value = ""
                                    transaction_result["kenanBanDetails"].append({
                                        "product_package_id": product_package_id_str,
                                        "kenan_ban": kenan_ban_value
                                    })
            result[transaction_id_clean] = transaction_result

        logger.info(
            "SWIFT product details retrieved | transaction_id=%s",
            transaction_id_clean,
        )
        return {"success": True, "result": result, "error": None}
    finally:
        await client.aclose()


tool = swift_get_product_details
