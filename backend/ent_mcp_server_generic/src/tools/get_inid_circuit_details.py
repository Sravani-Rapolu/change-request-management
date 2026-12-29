import logging
from typing import Any, Dict, List

import httpx

from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.credentials import get_credential
from src.utils.common_utils import get_async_http_client
from src.utils.validation_helpers import (
    validate_service_id_list,
    create_error_response,
)

logger = logging.getLogger(__name__)

_CFG = get_tool_config("get_inid_circuit_details")

# Maps output field name -> circuit-level MeshAPI field (within each CircuitDetails item).

_CIRCUIT_FIELD_MAP = {
    "hybrid_circuit": "HybridCircuit",
    "hybrid_circuit1": "HybridCircuit1",
    "circuit_source_system": "CircuitSourceSystem",
    "circuit_or_service": "CircuitOrService",
    "circuit_vendor": "CircuitVendor",
    "circuit_role": "CircuitRole",
    "service_component_id": "ServiceComponentID",
    "ecckt":"ECCKT"
}


def _is_hybrid_circuit(circuit: Dict[str, Any]) -> bool:
    """Check if a circuit has a populated HybridCircuit or HybridCircuit1 field.

    Args:
        circuit: Circuit record dict from MeshAPI response

    Returns:
        True if either HybridCircuit or HybridCircuit1 is non-empty (after trim), False otherwise
    """
    values = (circuit.get("HybridCircuit"), circuit.get("HybridCircuit1"))
    return any(value is not None and bool(str(value).strip()) for value in values)


async def _process_single_circuit(
    service_id: str,
    client: httpx.AsyncClient,
    access_token: str,
    timeout: int,
    api: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Process a single service ID (string) via MeshAPI.

    Args:
        service_id: Single numeric service ID (string) to process
        client: Async HTTP client
        access_token: OAuth access token
        timeout: Request timeout
        api: API configuration dict

    Returns:
        Result dict with structure:
        - On success: {"service_id": ..., "records": [{...}, ...]} (only hybrid circuits; empty if none found)
        - On failure: {"service_id": ..., "success": False, "error": {"type": "...", "message": "..."}}
    """
    api_url = api["rest_url"]
    mesh_userid = api.get("_mesh_userid")  # Will be passed from main function
    
    request_body = {"SearchValue": service_id, "Userid": mesh_userid}
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {access_token}",
    }

    logger.debug("Calling MeshAPI | service_id=%s", service_id)

    try:
        resp = await client.post(api_url, headers=headers, json=request_body, timeout=timeout)
        resp.raise_for_status()
        logger.debug("MeshAPI request succeeded (HTTP %s) | service_id=%s", resp.status_code, service_id)
    except httpx.TimeoutException:
        logger.error("MeshAPI request timed out | service_id=%s", service_id)
        return {
            "service_id": service_id,
            "success": False,
            "error": {"type": "ConnectionError", "message": "The MeshAPI request timed out."},
        }
    except httpx.RequestError as e:
        logger.error("MeshAPI network error: %s | service_id=%s", type(e).__name__, service_id)
        return {
            "service_id": service_id,
            "success": False,
            "error": {"type": "ConnectionError", "message": "A network error occurred while calling the MeshAPI."},
        }
    except httpx.HTTPStatusError as e:
        status_code = e.response.status_code if e.response is not None else None
        logger.error("MeshAPI returned HTTP error | status_code=%s | service_id=%s", status_code, service_id)
        if status_code is not None and 400 <= status_code < 500:
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "QueryError", "message": f"MeshAPI returned HTTP {status_code}."},
            }
        else:
            return {
                "service_id": service_id,
                "success": False,
                "error": {"type": "ConnectionError", "message": f"MeshAPI returned HTTP {status_code}."},
            }

    # Parse response
    if not resp.content:
        logger.debug("MeshAPI returned empty response | service_id=%s", service_id)
        return {"service_id": service_id, "records": [], "message": f"No records found for {service_id}."}

    try:
        result = resp.json()
        logger.debug("MeshAPI response parsed | service_id=%s", service_id)
    except ValueError:
        logger.error("MeshAPI response invalid JSON | service_id=%s", service_id)
        return {
            "service_id": service_id,
            "success": False,
            "error": {"type": "QueryError", "message": "MeshAPI returned invalid JSON."},
        }

    # Extract circuit details
    circuits = [
        c for c in (result.get("CircuitDetails") if isinstance(result, dict) else None) or []
        if isinstance(c, dict)
    ]

    if not circuits:
        logger.debug("No records found | service_id=%s", service_id)
        return {"service_id": service_id, "records": [], "message": f"No records found for {service_id}."}

    # Filter to hybrid circuits only
    hybrid_circuits = [c for c in circuits if _is_hybrid_circuit(c)]

    if not hybrid_circuits:
        logger.debug("No hybrid circuits found | service_id=%s", service_id)
        return {"service_id": service_id, "records": [], "message": f"No hybrid circuits found for {service_id}."}

    records = []
    for circuit in hybrid_circuits:
        record = {out_key: circuit.get(src_key) for out_key, src_key in _CIRCUIT_FIELD_MAP.items()}
        records.append(record)

    logger.debug("MeshAPI returned %d hybrid circuit record(s) (from %d total) | service_id=%s", len(records), len(circuits), service_id)

    return {"service_id": service_id, "records": records}


@mcp.tool()
async def get_inid_circuit_details(service_ids: List[str]) -> Dict[str, Any]:
    """Retrieve hybrid circuit details from the MeshAPI for given service ID(s).

    Authenticates via OAuth 2.0 client credentials and submits POST requests
    to the MeshAPI. For each Service ID (string), the ``CircuitDetails`` array typically
    contains the parent circuit plus several related child records (OVC, UNI,
    OVC EndPoint, Ethernet Bearer, Offnet Leased Access) that share the same
    SearchValue. Only hybrid circuits (those with a populated HybridCircuit or 
    HybridCircuit1 field) are extracted and normalized into a standard field set.

    The following 7 fields are extracted from each hybrid circuit:
    - hybrid_circuit, hybrid_circuit1, circuit_source_system, circuit_or_service,
      circuit_vendor, circuit_role, service_component_id

    Batch processing: Obtains a single OAuth token and processes all IDs sequentially.
    Returns per-ID results and summary counts.

    Args:
        service_ids: List of Service IDs. Each may be a numeric string
            (e.g. "687608") or an ECCKT/circuit-style ID
            (e.g. "BDSS3485,00/VLXX/687608/LVLC"). Maximum 100 IDs per request.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the operation succeeded.
            - result (list): Array of results per service ID, each containing:
              * service_id (str): The input service ID
              * records (list): Normalized hybrid circuit records with the 7 extracted fields.
                Each record is a dict with keys: hybrid_circuit, hybrid_circuit1,
                circuit_source_system, circuit_or_service, circuit_vendor, circuit_role,
                service_component_id (empty list if no hybrid circuits found)
              * success (bool | missing): False if individual lookup failed
              * error (dict | missing): Error details on per-item failure
            - error (dict | None): Contains 'type' and 'message' on global failure.
            - summary (dict): Counts of {total, succeeded, failed}
              Possible error types: ValidationError, AuthenticationError,
              ConnectionError, QueryError.
    """
    # ===== INPUT VALIDATION =====
    try:
        is_valid, error_msg, service_ids_list = validate_service_id_list(service_ids, "service_ids", max_size=100)
        if not is_valid:
            logger.warning("Validation failed: %s", error_msg)
            return create_error_response("ValidationError", error_msg)

        logger.info("get_inid_circuit_details invoked | count=%d | ids=%s", len(service_ids_list), service_ids_list)
    except Exception as e:
        logger.error("Unexpected error during validation: %s", e, exc_info=True)
        return create_error_response("ValidationError", "An unexpected error occurred during validation.")

    api = _CFG["api"]
    timeout = api.get("timeout", 30)
    client = get_async_http_client(timeout=timeout)

    # ===== RETRIEVE CREDENTIALS =====
    try:
        client_id = get_credential(api["user_secret_name"])
        client_secret = get_credential(api["password_secret_name"])
        mesh_userid = get_credential(api["mesh_userid_secret_name"])
    except Exception as e:
        logger.error("Failed to obtain credentials: %s", e, exc_info=True)
        await client.aclose()
        return create_error_response("AuthenticationError", "MeshAPI credentials not configured.")

    if not client_id or not client_secret or not mesh_userid:
        logger.error("MeshAPI credentials not configured")
        await client.aclose()
        return create_error_response("AuthenticationError", "MeshAPI credentials are not configured. Please check Key Vault secrets.")

    # ===== REQUEST OAUTH TOKEN =====
    token_url = api["token_url"]
    access_token = None
    
    logger.info("Requesting OAuth token")

    try:
        token_resp = await client.post(
            token_url,
            data={
                "grant_type": "client_credentials",
                "client_id": client_id,
                "client_secret": client_secret,
            },
            timeout=timeout,
        )
        token_resp.raise_for_status()
        logger.info("OAuth token obtained successfully")
        
        token_json = token_resp.json()
        access_token = token_json.get("access_token")
        if not access_token:
            logger.error("OAuth response did not contain an access_token")
            await client.aclose()
            return create_error_response("AuthenticationError", "Authentication failed: access token was not returned by the service.")
        logger.debug("access_token extracted from OAuth response")
    except httpx.TimeoutException:
        logger.error("OAuth token request timed out")
        await client.aclose()
        return create_error_response("ConnectionError", "The token request timed out.")
    except httpx.RequestError as e:
        logger.error("OAuth token request network error: %s", type(e).__name__)
        await client.aclose()
        return create_error_response("ConnectionError", "A network error occurred while requesting an access token.")
    except httpx.HTTPStatusError as e:
        status_code = e.response.status_code if e.response is not None else None
        logger.error("OAuth token request failed | status_code=%s", status_code)
        await client.aclose()
        if status_code in (401, 403):
            return create_error_response("AuthenticationError", "Authentication failed while requesting an access token.")
        return create_error_response("ConnectionError", "The authentication service returned an unexpected response.")
    except ValueError:
        logger.error("OAuth response is not valid JSON")
        await client.aclose()
        return create_error_response("AuthenticationError", "The authentication service returned an invalid response.")

    # Pass mesh_userid to the helper function via API config temporarily
    api["_mesh_userid"] = mesh_userid

    # ===== PROCESS EACH SERVICE ID =====
    results = []
    succeeded = 0
    failed = 0

    for service_id in service_ids_list:
        result = await _process_single_circuit(service_id, client, access_token, timeout, api)
        results.append(result)
        
        if result.get("success") is False:
            failed += 1
            logger.warning("Service ID processing failed | service_id=%s | error=%s", service_id, result.get("error", {}).get("type"))
        else:
            succeeded += 1
            logger.debug("Service ID processed successfully | service_id=%s", service_id)

    await client.aclose()

    logger.info("get_inid_circuit_details completed | total=%d | succeeded=%d | failed=%d", len(results), succeeded, failed)
    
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




tool = get_inid_circuit_details
