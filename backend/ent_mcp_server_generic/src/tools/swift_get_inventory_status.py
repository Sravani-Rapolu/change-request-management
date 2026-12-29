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

_CFG = get_tool_config("swift_get_inventory_status")


@mcp.tool()
async def swift_get_inventory_status(
    product_package_ids: List[str],
) -> Dict[str, Any]:
    """Fetch inventory status for product packages from SWIFT/OpsConsole API.

    Args:
        product_package_ids: List of product package identifiers (numeric strings).

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the request succeeded.
            - result (dict | None): Contains results array on success.
            - error (dict | None): Contains ``type`` and ``message`` on failure.
              Possible error types are ValidationError, ConnectionError,
              QueryError, and AuthenticationError.
    """
    is_valid, err, product_package_ids_clean = validate_numeric_string_list(
        product_package_ids, "product_package_ids"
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

        results = []
        for product_package_id_clean in product_package_ids_clean:
            inventory_url = api["inventory_url"].format(
                product_package_id=product_package_id_clean
            )
            try:
                logger.info(
                    "Fetching SWIFT inventory status | product_package_id=%s",
                    product_package_id_clean,
                )
                response = await client.get(
                    inventory_url,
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
                    "SWIFT API request failed | product_package_id=%s | status_code=%s",
                    product_package_id_clean,
                    status_code,
                )
                if status_code in (401, 403):
                    return create_error_response(
                        "AuthenticationError",
                        "Authentication failed while accessing the SWIFT API.",
                    )
                if status_code == 404:
                    results.append({
                        "product_package_id": product_package_id_clean,
                        "success": False,
                        "error": {
                            "type": "QueryError",
                            "message": f"Product package ID {product_package_id_clean} was not found.",
                        },
                    })
                    continue
                results.append({
                    "product_package_id": product_package_id_clean,
                    "success": False,
                    "error": {
                        "type": "QueryError",
                        "message": "The SWIFT API returned an unexpected response.",
                    },
                })
                continue
            except httpx.RequestError:
                logger.error(
                    "SWIFT API network error | product_package_id=%s",
                    product_package_id_clean,
                    exc_info=True,
                )
                results.append({
                    "product_package_id": product_package_id_clean,
                    "success": False,
                    "error": {
                        "type": "ConnectionError",
                        "message": "A network error occurred while connecting to the SWIFT API.",
                    },
                })
                continue

            try:
                inventory_response = response.json()
            except ValueError:
                logger.error(
                    "SWIFT API returned invalid JSON | product_package_id=%s",
                    product_package_id_clean,
                    exc_info=True,
                )
                results.append({
                    "product_package_id": product_package_id_clean,
                    "success": False,
                    "error": {
                        "type": "QueryError",
                        "message": "The SWIFT API returned an invalid response.",
                    },
                })
                continue

            if (
                not isinstance(inventory_response, dict)
                or "inventoryStatus" not in inventory_response
            ):
                logger.error(
                    "SWIFT API returned unexpected payload | product_package_id=%s",
                    product_package_id_clean,
                )
                results.append({
                    "product_package_id": product_package_id_clean,
                    "success": False,
                    "error": {
                        "type": "QueryError",
                        "message": "The SWIFT API returned an invalid response.",
                    },
                })
                continue

            if "inventoryStatus" not in inventory_response:
                logger.error(
                    "SWIFT API response missing inventoryStatus key | product_package_id=%s",
                    product_package_id_clean,
                )
                results.append({
                    "product_package_id": product_package_id_clean,
                    "success": False,
                    "error": {
                        "type": "QueryError",
                        "message": "The SWIFT API returned an invalid response.",
                    },
                })
                continue

            inventory_status = inventory_response["inventoryStatus"]

            results.append({
                "product_package_id": product_package_id_clean,
                "success": True,
                "inventoryStatus": inventory_status,
            })

            logger.info(
                "SWIFT inventory status retrieved | product_package_id=%s",
                product_package_id_clean,
            )

        return {"success": True, "result": {"results": results}, "error": None}
    finally:
        await client.aclose()


tool = swift_get_inventory_status
