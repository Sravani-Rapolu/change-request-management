from typing import Any, Dict, Optional, Tuple
import logging
import base64
from datetime import datetime, timedelta

import httpx
import oracledb
from pydantic import BaseModel

from src.mcp_instance import mcp
from src.config.tool_config_loader import get_tool_config
from src.utils.common_utils import get_async_http_client
from src.utils.credentials import get_credential
from src.utils.oracle_db import connect_oracle
from src.utils.validation_helpers import (
    MAX_BUSORG_LEN,
    PATTERN_ALPHANUMERIC_HYPHEN,
    create_error_response,
    validate_account_id,
    validate_circuit_id,
    validate_date_format,
    validate_enum,
    validate_non_empty_string,
    validate_order_id,
    validate_service_id,
    validate_string_format,
    validate_string_length,
)

logger = logging.getLogger(__name__)

_CFG_CASPER = get_tool_config("casper_get_service_details")
_CFG_CORE = get_tool_config("core_get_circuit_order_status")
_CFG_LIMS = get_tool_config("lims_get_service_status")
_CFG_EFLOW = get_tool_config("eflow_get_order_details")
_CFG_FUSION = get_tool_config("fusion_get_csp_contact")

PARAMETERS_SPEC = [
    {
        "name": "request",
        "type": "object",
        "description": "Routing request payload with `system` or `source` and module-specific fields"
    }
]


RouteSpec = Tuple[Any, Tuple[str, ...]]


class RetrieveTicketData(BaseModel):
    ticket_id: str
    billing_account_number: str
    service_id: str
    customer_name: str
    customer_number: str
    queue_name: str
    dispatched_date: str
    disconnect_billing_stop_date: str
    notes_date: str
    loa_date: str
    service_disconnect_reason: str
    extraction_successful: bool


class ValidateDatesData(BaseModel):
    bsd_validation_result: Optional[dict] = None
    commit_date_validation_result: Optional[dict] = None


class ValidateCasperData(BaseModel):
    casper_circuit_status: dict
    beed: Optional[str]
    circuit_id: Optional[str]
    ubi: Optional[str]


class ValidateCoreData(BaseModel):
    core_validation_result: dict
    ins_order_status: str
    meet_point_cd: Optional[str]
    carrier_name: Optional[str]


class ValidateLimsData(BaseModel):
    lims_validation_result: dict
    engineering_order_id: Optional[str]


class ValidateEflowData(BaseModel):
    eflow_validation_result: dict


class ValidateFusionData(BaseModel):
    fusion_validation_result: dict


class FinalResponse(BaseModel):
    retrieve_ticket: RetrieveTicketData
    validate_dates: ValidateDatesData
    validate_casper: ValidateCasperData
    validate_core: ValidateCoreData
    validate_lims: ValidateLimsData
    validate_eflow: ValidateEflowData
    validate_fusion: ValidateFusionData


def _now_timestamp() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _step_output(status: str, data: dict) -> dict:
    return {
        "status": status,
        "timestamp": _now_timestamp(),
        "data": data,
    }


def _success_to_pass_fail(success: Any) -> str:
    return "PASSED" if success is True else "FAILED"


def _safe_timestamp(node: Optional[dict]) -> str:
    if isinstance(node, dict) and isinstance(node.get("timestamp"), str) and node.get("timestamp"):
        return node["timestamp"]
    return _now_timestamp()


def _normalize_final_response(final_response: FinalResponse) -> Dict[str, Any]:
    # retrieve_ticket (standard node envelope)
    retrieve_ticket_node = {
        "status": "completed",
        "timestamp": _now_timestamp(),
        "data": final_response.retrieve_ticket.model_dump(),
    }

    # validate_dates
    bsd_node = final_response.validate_dates.bsd_validation_result or {}
    bsd_raw = bsd_node.get("data") if isinstance(bsd_node, dict) else {}
    bsd_result = bsd_raw.get("result") if isinstance(bsd_raw, dict) and isinstance(bsd_raw.get("result"), dict) else {}
    validate_dates_node = {
        "status": "completed",
        "timestamp": _safe_timestamp(bsd_node),
        "data": {
            "bsd_date": bsd_result.get("final_bsd"),
            "bsd_passed": bsd_result.get("validation_result") == "PASS",
            "validation_type": "BSD",
            "date_source": "notes/LOA matched",
        },
    }

    # validate_casper
    casper_node = final_response.validate_casper.casper_circuit_status or {}
    casper_raw = casper_node.get("data") if isinstance(casper_node, dict) else {}
    validate_casper_node = {
        "status": "completed",
        "timestamp": _safe_timestamp(casper_node),
        "data": {
            "beed": final_response.validate_casper.beed,
            "circuit_id": final_response.validate_casper.circuit_id,
            "status": _success_to_pass_fail(casper_raw.get("success") if isinstance(casper_raw, dict) else None),
            "ubi": final_response.validate_casper.ubi,
        },
    }

    # validate_core
    core_node = final_response.validate_core.core_validation_result or {}
    core_raw = core_node.get("data") if isinstance(core_node, dict) else {}
    ins_order_status = final_response.validate_core.ins_order_status
    meet_point_cd = final_response.validate_core.meet_point_cd
    reason = None
    if ins_order_status == "CLS" and isinstance(meet_point_cd, str) and "NO MEET POINT" in meet_point_cd.upper():
        reason = "INS_ORDER_STATUS is CLS and MEET_POINT_CD indicates No Meet Point"
    validate_core_node = {
        "status": "completed",
        "timestamp": _safe_timestamp(core_node),
        "data": {
            "validation_status": _success_to_pass_fail(core_raw.get("success") if isinstance(core_raw, dict) else None),
            "validation_reason": reason,
            "ins_order_status": ins_order_status,
            "meet_point_cd": meet_point_cd,
            "carrier_name": final_response.validate_core.carrier_name,
        },
    }

    # validate_lims
    lims_node = final_response.validate_lims.lims_validation_result or {}
    lims_raw = lims_node.get("data") if isinstance(lims_node, dict) else {}
    validate_lims_node = {
        "status": "completed",
        "timestamp": _safe_timestamp(lims_node),
        "data": {
            "validation_status": _success_to_pass_fail(lims_raw.get("success") if isinstance(lims_raw, dict) else None),
            "engineering_order_id": final_response.validate_lims.engineering_order_id,
        },
    }

    # validate_eflow (forced shape)
    eflow_node = final_response.validate_eflow.eflow_validation_result or {}
    validate_eflow_node = {
        "status": "in_progress",
        "timestamp": _safe_timestamp(eflow_node),
        "data": {},
    }

    # validate_fusion
    fusion_node = final_response.validate_fusion.fusion_validation_result or {}
    fusion_raw = fusion_node.get("data") if isinstance(fusion_node, dict) else {}
    fusion_result = fusion_raw.get("result") if isinstance(fusion_raw, dict) and isinstance(fusion_raw.get("result"), dict) else {}
    validate_fusion_node = {
        "status": "completed",
        "timestamp": _safe_timestamp(fusion_node),
        "data": {
            "validation_status": _success_to_pass_fail(fusion_raw.get("success") if isinstance(fusion_raw, dict) else None),
            "customer_number": fusion_result.get("customer_number"),
        },
    }

    return {
        "retrieve_ticket": retrieve_ticket_node,
        "validate_dates": validate_dates_node,
        "validate_casper": validate_casper_node,
        "validate_core": validate_core_node,
        "validate_lims": validate_lims_node,
        "validate_eflow": validate_eflow_node,
        "validate_fusion": validate_fusion_node,
    }


def _as_str(value: Any) -> str:
    if value is None:
        return ""
    return str(value)


def _extract_ops_payload(opsconsole_input: Dict[str, Any]) -> Dict[str, Any]:
    if isinstance(opsconsole_input.get("result"), dict):
        return opsconsole_input["result"]
    return opsconsole_input


def retrieve_ticket(opsconsole_input: Dict[str, Any]) -> RetrieveTicketData:
    payload = _extract_ops_payload(opsconsole_input)
    customer = payload.get("customer") if isinstance(payload.get("customer"), dict) else {}
    return RetrieveTicketData(
        ticket_id=_as_str(payload.get("ticket_id") or payload.get("ticketId")),
        billing_account_number=_as_str(payload.get("billing_account_number") or payload.get("ban")),
        service_id=_as_str(payload.get("service_id")),
        customer_name=_as_str(payload.get("customer_name") or customer.get("customerName") or customer.get("name")),
        customer_number=_as_str(payload.get("customer_number") or payload.get("customerNumber") or customer.get("customerNumber")),
        queue_name=_as_str(payload.get("queue_name") or payload.get("queueName")),
        dispatched_date=_as_str(payload.get("dispatched_date") or payload.get("dispatchedDate")),
        disconnect_billing_stop_date=_as_str(payload.get("disconnect_billing_stop_date")),
        notes_date=_as_str(payload.get("notes_date")),
        loa_date=_as_str(payload.get("loa_date")),
        service_disconnect_reason=_as_str(payload.get("service_disconnect_reason")),
        extraction_successful=bool(opsconsole_input.get("success", True)),
    )


async def validate_dates(state: Dict[str, Any]) -> ValidateDatesData:
    created_date = state["retrieve_ticket"].notes_date or state["retrieve_ticket"].loa_date or state["retrieve_ticket"].dispatched_date
    product_type = _as_str(state.get("product_type") or "QCC")

    bsd_data: dict
    commit_data: dict

    try:
        bsd_result = await validate_billing_start_date_local(created_date=created_date, product_type=product_type)
        bsd_data = _step_output("completed", bsd_result)
    except Exception as exc:
        bsd_data = _step_output(
            "completed",
            {"success": False, "result": None, "error": {"type": type(exc).__name__, "message": str(exc)}},
        )

    try:
        commit_result = await validate_commit_date_local(created_date=created_date, product_type=product_type)
        commit_data = _step_output("completed", commit_result)
    except Exception as exc:
        commit_data = _step_output(
            "completed",
            {"success": False, "result": None, "error": {"type": type(exc).__name__, "message": str(exc)}},
        )

    return ValidateDatesData(
        bsd_validation_result=bsd_data,
        commit_date_validation_result=commit_data,
    )


async def validate_casper(state: Dict[str, Any]) -> ValidateCasperData:
    rt = state["retrieve_ticket"]
    try:
        casper_result = await casper_get_service_details_local(rt.billing_account_number, rt.service_id)
    except Exception as exc:
        casper_result = {"success": False, "result": None, "error": {"type": type(exc).__name__, "message": str(exc)}}

    casper_row = casper_result.get("result") if isinstance(casper_result, dict) and isinstance(casper_result.get("result"), dict) else {}
    wrapped = _step_output("completed", casper_result)

    return ValidateCasperData(
        casper_circuit_status=wrapped,
        beed=_as_str(casper_row.get("BILL_EFF_END_DATE")) or "",
        circuit_id=_as_str(casper_row.get("CIRCUIT_ID")) or None,
        ubi=_as_str(casper_row.get("UBI")) or None,
    )


async def validate_core(state: Dict[str, Any]) -> ValidateCoreData:
    circuit_id = state["validate_casper"].circuit_id or ""
    try:
        core_result = await core_get_circuit_order_status_local(circuit_id)
    except Exception as exc:
        core_result = {"success": False, "result": None, "error": {"type": type(exc).__name__, "message": str(exc)}}

    core_row = core_result.get("result") if isinstance(core_result, dict) and isinstance(core_result.get("result"), dict) else {}
    wrapped = _step_output("completed", core_result)

    return ValidateCoreData(
        core_validation_result=wrapped,
        ins_order_status=_as_str(core_row.get("INS_ORDER_STATUS")),
        meet_point_cd=_as_str(core_row.get("MEET_POINT_CD")) or None,
        carrier_name=_as_str(core_row.get("CARRIER_NAME")) or None,
    )


async def validate_lims(state: Dict[str, Any]) -> ValidateLimsData:
    service_id = state["retrieve_ticket"].service_id
    try:
        lims_result = await lims_get_service_status_local(service_id)
    except Exception as exc:
        lims_result = {"success": False, "result": None, "error": {"type": type(exc).__name__, "message": str(exc)}}

    lims_row = lims_result.get("result") if isinstance(lims_result, dict) and isinstance(lims_result.get("result"), dict) else {}
    wrapped = _step_output("completed", lims_result)

    return ValidateLimsData(
        lims_validation_result=wrapped,
        engineering_order_id=_as_str(lims_row.get("engineering_order_id")) or None,
    )


async def validate_eflow(state: Dict[str, Any]) -> ValidateEflowData:
    order_id = state["validate_lims"].engineering_order_id
    try:
        eflow_result = await eflow_get_order_details_local(order_id) if order_id is not None else {
            "success": False,
            "result": None,
            "error": {"type": "ValidationError", "message": "engineering_order_id is missing"},
        }
    except Exception as exc:
        eflow_result = {"success": False, "result": None, "error": {"type": type(exc).__name__, "message": str(exc)}}

    return ValidateEflowData(
        eflow_validation_result=_step_output("completed", eflow_result),
    )


async def validate_fusion(state: Dict[str, Any]) -> ValidateFusionData:
    busorg = state["retrieve_ticket"].customer_number
    try:
        fusion_result = await fusion_get_csp_contact_local(busorg)
    except Exception as exc:
        fusion_result = {"success": False, "result": None, "error": {"type": type(exc).__name__, "message": str(exc)}}

    return ValidateFusionData(
        fusion_validation_result=_step_output("completed", fusion_result),
    )


async def process_opsconsole_validation(opsconsole_input: Dict[str, Any]) -> FinalResponse:
    state: Dict[str, Any] = {
        "product_type": _as_str(opsconsole_input.get("product_type") or "QCC"),
    }

    # 1. retrieve_ticket
    state["retrieve_ticket"] = retrieve_ticket(opsconsole_input)

    # 2. validate_dates
    state["validate_dates"] = await validate_dates(state)

    # 3. validate_casper
    state["validate_casper"] = await validate_casper(state)

    # 4. validate_core
    state["validate_core"] = await validate_core(state)

    # 5. validate_lims
    state["validate_lims"] = await validate_lims(state)

    # 6. validate_eflow
    state["validate_eflow"] = await validate_eflow(state)

    # 7. validate_fusion
    state["validate_fusion"] = await validate_fusion(state)

    return FinalResponse(
        retrieve_ticket=state["retrieve_ticket"],
        validate_dates=state["validate_dates"],
        validate_casper=state["validate_casper"],
        validate_core=state["validate_core"],
        validate_lims=state["validate_lims"],
        validate_eflow=state["validate_eflow"],
        validate_fusion=state["validate_fusion"],
    )


def _is_lumen_holiday_2026(date: datetime) -> bool:
    """Check whether the given date falls on a Lumen corporate holiday."""
    lumen_holidays_2026 = [
        datetime(2026, 1, 1),   # New Year's Day
        datetime(2026, 1, 19),  # Martin Luther King Jr. Day
        datetime(2026, 2, 16),  # Presidents Day
        datetime(2026, 5, 25),  # Memorial Day
        datetime(2026, 7, 3),   # Independence Day (observed)
        datetime(2026, 9, 7),   # Labor Day
        datetime(2026, 11, 26), # Thanksgiving
        datetime(2026, 11, 27), # Day after Thanksgiving
        datetime(2026, 12, 25), # Christmas
    ]
    date_only = datetime(date.year, date.month, date.day)
    return date_only in lumen_holidays_2026


def _get_next_working_day_2026(date: datetime) -> datetime:
    """Return the next working day that is not a weekend or Lumen holiday."""
    next_day = date
    while next_day.weekday() >= 5 or _is_lumen_holiday_2026(next_day):
        next_day += timedelta(days=1)
    return next_day


async def casper_get_service_details_local(billing_account_number: str, service_id: str) -> Dict[str, Any]:
    response_body = {"success": False, "result": None, "error": None}
    result_body = {"PRODUCT_ACCOUNT_ID": None, "BILL_EFF_END_DATE": None, "CIRCUIT_ID": None, "SERVICE_ID": service_id, "UBI": None}

    is_valid, error_msg = validate_account_id(billing_account_number)
    if not is_valid:
        return create_error_response("ValidationError", error_msg)

    is_valid, error_msg = validate_service_id(service_id)
    if not is_valid:
        return create_error_response("ValidationError", error_msg)

    billing_acct_clean = billing_account_number.strip()
    service_id_clean = service_id.strip()

    try:
        db = _CFG_CASPER["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        conn = await connect_oracle(
            user=get_credential(db["user_secret_name"]),
            password=get_credential(db["password_secret_name"]),
            dsn=dsn,
        )
    except Exception:
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        return response_body

    try:
        async with conn:
            cursor = conn.cursor()

            try:
                await cursor.execute(
                    _CFG_CASPER["query"],
                    {"billing_account_number": billing_acct_clean, "service_id": service_id_clean, "UBI": None},
                )
                rows = await cursor.fetchall()
                cols = [d[0] for d in cursor.description] if cursor.description else []
            except Exception:
                response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
                return response_body

        if rows:
            if "PRODUCT_ACCOUNT_ID" in cols:
                product_acc_id = rows[0][cols.index("PRODUCT_ACCOUNT_ID")]
                result_body["PRODUCT_ACCOUNT_ID"] = product_acc_id if product_acc_id is not None else None
            if "BILL_EFF_END_DATE" in cols:
                bill_date = rows[0][cols.index("BILL_EFF_END_DATE")]
                result_body["BILL_EFF_END_DATE"] = bill_date.strftime("%Y-%m-%d") if bill_date else None
            if "CIRCUIT_ID" in cols:
                circuit_id_filtered = str(service_id_clean) if service_id_clean is not None else None
                circuit_id_filtered = circuit_id_filtered.split("-")[1] if "-" in circuit_id_filtered else circuit_id_filtered
                result_body["CIRCUIT_ID"] = circuit_id_filtered if circuit_id_filtered is not None else None
            if "UBI" in cols:
                ubi = rows[0][cols.index("UBI")]
                result_body["UBI"] = str(ubi) if ubi is not None else None
            if "OCCURRENCE_NUMBER" in cols:
                occ_number = rows[0][cols.index("OCCURRENCE_NUMBER")]
                result_body["OCCURRENCE_NUMBER"] = str(occ_number) if occ_number is not None else None

        response_body["success"] = True
        response_body["result"] = result_body
        return response_body

    except Exception:
        response_body["error"] = {"type": "QueryError", "message": "An unexpected error occurred. Please try again later."}
        return response_body


async def core_get_circuit_order_status_local(circuit_id: str) -> Dict[str, Any]:
    response_body = {
        "success": False,
        "result": None,
        "error": None,
    }

    result_body = {
        "INS_ORDER_STATUS": None,
        "MEET_POINT_CD": None,
    }

    is_valid, error_msg = validate_circuit_id(circuit_id)
    if not is_valid:
        return create_error_response("ValidationError", error_msg)

    circuit_id_clean = circuit_id.strip()

    try:
        db = _CFG_CORE["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        conn = await connect_oracle(
            user=get_credential(db["user_secret_name"]),
            password=get_credential(db["password_secret_name"]),
            dsn=dsn,
        )
    except Exception:
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        return response_body

    try:
        async with conn:
            cursor = conn.cursor()

            await cursor.execute(_CFG_CORE["queries"]["ins_order_status"], {"circuit_id": circuit_id})
            rows = await cursor.fetchall()
            cols = [d[0] for d in cursor.description] if cursor.description else []

            for row in rows:
                if row[cols.index("ACTION_CD")] == "INS":
                    result_body["INS_ORDER_STATUS"] = row[cols.index("ORDER_STATUS_CD")]
                    break

            await cursor.execute(_CFG_CORE["queries"]["circuit_endpoint"], {"circuit_id": circuit_id})
            rows = await cursor.fetchall()
            cols = [d[0] for d in cursor.description] if cursor.description else []

            if rows and len(rows) > 0:
                carrier_name = rows[0][cols.index("OTHER_CIRC_DSC")]
                result_body["CARRIER_NAME"] = carrier_name

                meet_point_cd = rows[0][cols.index("MEET_POINT_CD")]

                if meet_point_cd:
                    await cursor.execute(_CFG_CORE["queries"]["meet_point_def"], {"meet_point_cd": meet_point_cd})
                    rows = await cursor.fetchall()
                    cols = [d[0] for d in cursor.description] if cursor.description else []

                    if rows and len(rows) > 0:
                        result_body["MEET_POINT_CD"] = rows[0][cols.index("MEET_POINT_DSC")]

        response_body["success"] = True
        response_body["result"] = result_body
        return response_body

    except oracledb.DatabaseError:
        response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
        return response_body
    except Exception:
        response_body["error"] = {"type": "QueryError", "message": "An unexpected error occurred. Please try again later."}
        return response_body


async def lims_get_service_status_local(service_id: str) -> Dict[str, Any]:
    response_body = {
        "success": False,
        "result": None,
        "error": None,
    }

    result_body = {
        "engineering_order_id": None,
        "service_status": None,
    }

    is_valid, error_msg = validate_service_id(service_id)
    if not is_valid:
        return create_error_response("ValidationError", error_msg)

    service_id_clean = service_id.strip()

    try:
        db = _CFG_LIMS["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        conn = await connect_oracle(
            user=get_credential(db["user_secret_name"]),
            password=get_credential(db["password_secret_name"]),
            dsn=dsn,
        )
    except Exception:
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        return response_body

    try:
        async with conn:
            cursor = conn.cursor()
            await cursor.execute(_CFG_LIMS["query"], {"service_id": service_id_clean})
            rows = await cursor.fetchall()
            cols = [d[0] for d in cursor.description] if cursor.description else []
    except Exception:
        response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
        response_body["success"] = False
        return response_body

    if rows:
        result_body["engineering_order_id"] = rows[0][cols.index("ENGINEERING_ORDER_ID")] if "ENGINEERING_ORDER_ID" in cols else None
        result_body["service_status"] = rows[0][cols.index("STATUS")] if "STATUS" in cols else None

    response_body["success"] = True
    response_body["result"] = result_body
    return response_body


async def eflow_get_order_details_local(order_id: str) -> Dict[str, Any]:
    response_body = {
        "success": False,
        "result": None,
        "error": None,
    }

    result_body = {
        "service_type_cd": None,
        "group_sls_ord_id": None,
    }

    is_valid, error_msg = validate_order_id(order_id)
    if not is_valid:
        return create_error_response("ValidationError", error_msg)

    order_id_stripped = order_id.strip()

    try:
        db = _CFG_EFLOW["database"]
        dsn = oracledb.makedsn(db["host"], db["port"], service_name=db["service_name"])
        conn = await connect_oracle(
            user=get_credential(db["user_secret_name"]),
            password=get_credential(db["password_secret_name"]),
            dsn=dsn,
        )
    except Exception:
        response_body["error"] = {"type": "ConnectionError", "message": "Unable to connect to the database. Please try again later."}
        response_body["success"] = False
        return response_body

    try:
        async with conn:
            cursor = conn.cursor()
            await cursor.execute(_CFG_EFLOW["query"], {"order_id": order_id_stripped})
            rows = await cursor.fetchall()
            cols = [d[0] for d in cursor.description] if cursor.description else []
    except Exception:
        response_body["error"] = {"type": "QueryError", "message": "An error occurred while querying the database."}
        response_body["success"] = False
        return response_body

    if rows:
        result_body["service_type_cd"] = rows[0][cols.index("SERVICE_TYPE_CD")] if "SERVICE_TYPE_CD" in cols else None
        result_body["group_sls_ord_id"] = rows[0][cols.index("GROUP_SLS_ORD_ID")] if "GROUP_SLS_ORD_ID" in cols else None

    response_body["success"] = True
    response_body["result"] = result_body
    return response_body


async def validate_billing_start_date_local(created_date: str, product_type: str = "QCC", lod_override: str = None) -> Dict[str, Any]:
    """Validate and calculate the Billing Start Date (BSD) according to business rules.

    Business Rules:
        1. BSD = Created Date + 30 calendar days.
        2. BSD cannot fall on a weekend or Lumen holiday; if it does, move to
           the next valid working day.
        3. If an LOD override date exists in ORION, use that date instead.

    Args:
        created_date: Ticket creation date in ``YYYY-MM-DD`` format.
        product_type: Product type identifier (default ``"QCC"``).
        lod_override: Optional LOD override date from ORION in ``YYYY-MM-DD``
            format.  When provided and valid, this date supersedes the
            calculated BSD.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the validation completed successfully.
            - result (dict | None): Contains created_date, product_type,
              preliminary_bsd, adjusted_bsd, final_bsd, bsd_day_of_week,
              lod_override_applied, validation_steps, and validation_result
              when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
    """
    try:
        is_valid, error_msg = validate_non_empty_string(created_date, "created_date")
        if not is_valid:
            return create_error_response("ValidationError", error_msg)
        
        is_valid, error_msg = validate_date_format(created_date, "created_date", "YYYY-MM-DD")
        if not is_valid:
            return create_error_response("ValidationError", error_msg)
        
        if product_type:
            is_valid, error_msg = validate_non_empty_string(product_type, "product_type")
            if not is_valid:
                return create_error_response("ValidationError", error_msg)
        
        if lod_override:
            is_valid, error_msg = validate_date_format(lod_override, "lod_override", "YYYY-MM-DD")
            if not is_valid:
                return create_error_response("ValidationError", error_msg)
        
        created_dt = datetime.strptime(created_date, "%Y-%m-%d")
        preliminary_bsd = created_dt + timedelta(days=30)
        
        validation_steps = []
        validation_steps.append(f"Step 1: Created Date = {created_date}")
        validation_steps.append(f"Step 2: Preliminary BSD = {created_date} + 30 days = {preliminary_bsd.strftime('%Y-%m-%d')}")
        
        adjusted_bsd = preliminary_bsd
        if preliminary_bsd.weekday() >= 5:
            validation_steps.append(f"Step 3: BSD falls on weekend ({preliminary_bsd.strftime('%A')})")
            adjusted_bsd = _get_next_working_day_2026(preliminary_bsd)
            validation_steps.append(f"        Moving to next working day: {adjusted_bsd.strftime('%Y-%m-%d')}")
        elif _is_lumen_holiday_2026(preliminary_bsd):
            validation_steps.append(f"Step 3: BSD falls on Lumen holiday")
            adjusted_bsd = _get_next_working_day_2026(preliminary_bsd)
            validation_steps.append(f"        Moving to next working day: {adjusted_bsd.strftime('%Y-%m-%d')}")
        else:
            validation_steps.append(f"Step 3: BSD is valid working day ({preliminary_bsd.strftime('%A')})")
        
        final_bsd = adjusted_bsd
        
        if lod_override:
            try:
                override_dt = datetime.strptime(lod_override, "%Y-%m-%d")
                validation_steps.append(f"Step 4: LOD Override found in ORION: {lod_override}")
                validation_steps.append(f"        Overriding calculated BSD with LOD override date")
                final_bsd = override_dt
            except ValueError:
                validation_steps.append(f"Step 4: LOD Override format invalid, using calculated BSD")
        else:
            validation_steps.append(f"Step 4: No LOD override in ORION, using calculated BSD")
        
        validation_steps.append(f"Step 5: Final BSD = {final_bsd.strftime('%Y-%m-%d')}")
        
        result = {
            "created_date": created_date,
            "product_type": product_type,
            "preliminary_bsd": preliminary_bsd.strftime("%Y-%m-%d"),
            "adjusted_bsd": adjusted_bsd.strftime("%Y-%m-%d"),
            "final_bsd": final_bsd.strftime("%Y-%m-%d"),
            "bsd_day_of_week": final_bsd.strftime("%A"),
            "lod_override_applied": bool(lod_override),
            "validation_steps": validation_steps,
            "validation_result": "PASS"
        }
        return {"success": True, "result": result, "error": None}
        
    except Exception as e:
        logger.error(f"validate_billing_start_date_local failed | created_date={created_date} | error={e}", exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "ValidationError", "message": "An unexpected error occurred during date validation. Please check your inputs and try again."}
        }


async def validate_commit_date_local(created_date: str, product_type: str) -> Dict[str, Any]:
    """Validate and calculate the Commit Date according to product-specific business rules.

    Business Rules:
        1. Commit Date = Created Date + 30 calendar days.
        2. **QCC**: Cannot be a weekend or Lumen holiday — move to the next
           working day.
        3. **VOIP**: Cannot be a Friday, weekend, or Lumen holiday — move to
           the next working day.

    Args:
        created_date: Ticket creation date in ``YYYY-MM-DD`` format.
        product_type: Product type — must be either ``"QCC"`` or ``"VOIP"``.

    Returns:
        A dictionary with the following structure:
            - success (bool): Whether the validation completed successfully.
            - result (dict | None): Contains created_date, product_type,
              preliminary_commit_date, final_commit_date,
              commit_date_day_of_week, validation_rule_applied,
              validation_steps, and validation_result when successful.
            - error (dict | None): Contains 'type' and 'message' on failure.
    """
    try:
        is_valid, error_msg = validate_non_empty_string(created_date, "created_date")
        if not is_valid:
            return create_error_response("ValidationError", error_msg)
        
        is_valid, error_msg = validate_date_format(created_date, "created_date", "YYYY-MM-DD")
        if not is_valid:
            return create_error_response("ValidationError", error_msg)
        
        is_valid, error_msg = validate_non_empty_string(product_type, "product_type")
        if not is_valid:
            return create_error_response("ValidationError", error_msg)
        
        product_type_upper = product_type.upper()
        is_valid, error_msg = validate_enum(product_type_upper, "product_type", ["QCC", "VOIP"])
        if not is_valid:
            return create_error_response("ValidationError", error_msg)
        
        product_type = product_type_upper
        
        created_dt = datetime.strptime(created_date, "%Y-%m-%d")
        preliminary_commit_date = created_dt + timedelta(days=30)
        
        validation_steps = []
        validation_steps.append(f"Step 1: Created Date = {created_date}")
        validation_steps.append(f"Step 2: Preliminary Commit Date = {created_date} + 30 days = {preliminary_commit_date.strftime('%Y-%m-%d')}")
        validation_steps.append(f"Step 3: Product Type = {product_type}")
        
        final_commit_date = preliminary_commit_date
        
        if product_type == "QCC":
            validation_steps.append("Step 4: QCC Validation Rules - Cannot be weekend or Lumen holiday")
            
            if preliminary_commit_date.weekday() >= 5:
                validation_steps.append(f"        Commit Date falls on weekend ({preliminary_commit_date.strftime('%A')})")
                final_commit_date = _get_next_working_day_2026(preliminary_commit_date)
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            elif _is_lumen_holiday_2026(preliminary_commit_date):
                validation_steps.append(f"        Commit Date falls on Lumen holiday")
                final_commit_date = _get_next_working_day_2026(preliminary_commit_date)
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            else:
                validation_steps.append(f"        Commit Date is valid working day ({preliminary_commit_date.strftime('%A')})")
                
        elif product_type == "VOIP":
            validation_steps.append("Step 4: VOIP Validation Rules - Cannot be Friday, weekend, or Lumen holiday")
            
            if preliminary_commit_date.weekday() == 4:
                validation_steps.append(f"        Commit Date falls on Friday")
                final_commit_date = _get_next_working_day_2026(preliminary_commit_date + timedelta(days=1))
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            elif preliminary_commit_date.weekday() >= 5:
                validation_steps.append(f"        Commit Date falls on weekend ({preliminary_commit_date.strftime('%A')})")
                final_commit_date = _get_next_working_day_2026(preliminary_commit_date)
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            elif _is_lumen_holiday_2026(preliminary_commit_date):
                validation_steps.append(f"        Commit Date falls on Lumen holiday")
                final_commit_date = _get_next_working_day_2026(preliminary_commit_date)
                validation_steps.append(f"        Moving to next working day: {final_commit_date.strftime('%Y-%m-%d')}")
            else:
                validation_steps.append(f"        Commit Date is valid working day ({preliminary_commit_date.strftime('%A')})")
        
        validation_steps.append(f"Step 5: Final Commit Date = {final_commit_date.strftime('%Y-%m-%d')} ({final_commit_date.strftime('%A')})")
        
        result = {
            "created_date": created_date,
            "product_type": product_type,
            "preliminary_commit_date": preliminary_commit_date.strftime("%Y-%m-%d"),
            "final_commit_date": final_commit_date.strftime("%Y-%m-%d"),
            "commit_date_day_of_week": final_commit_date.strftime("%A"),
            "validation_rule_applied": f"QCC: Weekend/Holiday check" if product_type == "QCC" else "VOIP: Friday/Weekend/Holiday check",
            "validation_steps": validation_steps,
            "validation_result": "PASS"
        }
        return {"success": True, "result": result, "error": None}
        
    except Exception as e:
        logger.error(f"validate_commit_date_local failed | created_date={created_date} | product_type={product_type} | error={e}", exc_info=True)
        return {
            "success": False,
            "result": None,
            "error": {"type": "ValidationError", "message": "An unexpected error occurred during date validation. Please check your inputs and try again."}
        }


async def fusion_get_csp_contact_local(busorg: str) -> Dict[str, Any]:
    is_valid, error_msg = validate_non_empty_string(busorg, "busorg")
    if not is_valid:
        return create_error_response("ValidationError", error_msg)

    is_valid, error_msg = validate_string_length(busorg, "busorg", MAX_BUSORG_LEN)
    if not is_valid:
        return create_error_response("ValidationError", error_msg)

    is_valid, error_msg = validate_string_format(
        busorg,
        "busorg",
        PATTERN_ALPHANUMERIC_HYPHEN,
        "alphanumeric characters and hyphens only",
    )
    if not is_valid:
        return create_error_response("ValidationError", error_msg)

    api = _CFG_FUSION["api"]
    timeout = api.get("timeout", 30)
    client = get_async_http_client(timeout=timeout)

    response_body = {
        "success": False,
        "result": None,
        "error": None,
    }

    result_body = {
        "customer_number": None,
        "first_name": None,
        "last_name": None,
        "email_address": None,
        "phone_number": None,
        "secondary_phone_number": None,
        "role_name": None,
    }

    username = get_credential(api["user_secret_name"])
    password = get_credential(api["password_secret_name"])

    token_url = api["token_url"]
    kmds_url = api["kmds_url"]

    try:
        basic_token = base64.b64encode(f"{username}:{password}".encode()).decode()
    except Exception:
        response_body["error"] = {"type": "ConnectionError", "message": "Failed to initialize authentication credentials."}
        await client.aclose()
        return response_body

    oauth_headers = {"Authorization": f"Basic {basic_token}"}

    try:
        oauth_resp = await client.post(token_url, headers=oauth_headers, timeout=timeout)
        oauth_resp.raise_for_status()
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        if status_code in (401, 403):
            response_body["error"] = {"type": "AuthenticationError", "message": "Authentication failed while requesting an access token. Please check your credentials."}
        elif isinstance(e, httpx.RequestError):
            response_body["error"] = {"type": "ConnectionError", "message": "A network error occurred while requesting an access token. Please try again later."}
        else:
            response_body["error"] = {"type": "ConnectionError", "message": "The authentication service returned an unexpected response. Please try again later."}
        await client.aclose()
        return response_body

    try:
        oauth_json = oauth_resp.json()
        access_token = oauth_json.get("access_token")
        if not access_token:
            response_body["error"] = {"type": "AuthenticationError", "message": "Authentication failed: access token was not returned by the service."}
            await client.aclose()
            return response_body
    except ValueError:
        response_body["error"] = {"type": "QueryError", "message": "The authentication service returned an invalid response. Please try again later."}
        await client.aclose()
        return response_body

    headers = {
        "Authorization": f"Bearer {access_token}",
    }

    params = {
        "q": f'dwSourceSystemCode=SFDC AND contactRoleContextType:ACCOUNT_TEAM AND sourceContactStatusCode:Active AND customerNumber:{busorg} AND roleName:"Customer Success Professional"'
    }

    try:
        resp = await client.get(kmds_url, headers=headers, params=params, timeout=timeout)
        resp.raise_for_status()

        formatted_resp = resp.json()
        contact_list = formatted_resp.get("contact", [])
        contact = contact_list[0] if contact_list else {}

        result_body["customer_number"] = contact.get("customerNumber")
        result_body["first_name"] = contact.get("firstName")
        result_body["last_name"] = contact.get("lastName")
        result_body["email_address"] = contact.get("emailAddress")
        result_body["phone_number"] = contact.get("phoneNumber")
        result_body["secondary_phone_number"] = contact.get("secondaryPhoneNumber")
        result_body["role_name"] = contact.get("roleName")

        response_body["success"] = True
        response_body["result"] = result_body

        await client.aclose()
        return response_body
    except (httpx.RequestError, httpx.HTTPStatusError) as e:
        status_code = e.response.status_code if isinstance(e, httpx.HTTPStatusError) and e.response is not None else None
        if status_code in (401, 403):
            response_body["error"] = {"type": "AuthenticationError", "message": "Authentication failed while accessing the API. Please check your credentials."}
        elif isinstance(e, httpx.RequestError):
            response_body["error"] = {"type": "ConnectionError", "message": "A network error occurred while connecting to the API. Please try again later."}
        else:
            response_body["error"] = {"type": "ConnectionError", "message": "The API returned an unexpected response. Please try again later."}
        await client.aclose()
        return response_body


_ROUTES: Dict[str, RouteSpec] = {
    "casper": (casper_get_service_details_local, ("billing_account_number", "service_id")),
    "core": (core_get_circuit_order_status_local, ("circuit_id",)),
    "lims": (lims_get_service_status_local, ("service_id",)),
    "eflow": (eflow_get_order_details_local, ("order_id",)),
    "fusion": (fusion_get_csp_contact_local, ("busorg",)),
    "validate_billing_start_date": (validate_billing_start_date_local, ("created_date",)),
    "validate_commit_date": (validate_commit_date_local, ("created_date", "product_type")),
}


def _build_wrapper_response(
    system: str,
    status: str,
    data: Any = None,
    error: Any = None,
) -> Dict[str, Any]:
    return {
        "system": system,
        "status": status,
        "data": data,
        "error": error,
    }


def _normalize_system(request: Dict[str, Any]) -> str:
    raw_system = request.get("system") or request.get("source")
    if isinstance(raw_system, str):
        return raw_system.strip().lower()
    return ""


async def _invoke_route(target: Any, args: list[Any]) -> Any:
    return await target(*args)


@mcp.tool()
async def green_mcp_tool(request: dict) -> dict:
    """Unified MCP tool interface that routes requests to module-specific tools.

    Supported systems/sources:
      - casper: requires billing_account_number, service_id
      - core: requires circuit_id
      - lims: requires service_id
      - eflow: requires order_id
      - fusion: requires busorg

    Returns standardized wrapper response:
      {
        "system": "<module_name>",
        "status": "success | failed | exception",
        "data": <original_response>,
        "error": <error_if_any>
      }
    """
    system = "unknown"

    try:
        if not isinstance(request, dict):
            return _build_wrapper_response(
                system=system,
                status="failed",
                data=None,
                error={"type": "ValidationError", "message": "request must be a dictionary"},
            )

        system = _normalize_system(request)

        if not system:
            final_response = await process_opsconsole_validation(request)
            return _normalize_final_response(final_response)

        if system not in _ROUTES:
            return _build_wrapper_response(
                system=system or "unknown",
                status="failed",
                data=None,
                error={
                    "type": "ValidationError",
                    "message": "Unsupported system/source. Expected one of: casper, core, lims, eflow, fusion",
                },
            )

        target_func, required_fields = _ROUTES[system]
        print(target_func, required_fields)
        missing_fields = [field for field in required_fields if field not in request]
        if missing_fields:
            return _build_wrapper_response(
                system=system,
                status="failed",
                data=None,
                error={
                    "type": "ValidationError",
                    "message": f"Missing required field(s) for {system}: {', '.join(missing_fields)}",
                },
            )

        args = [request[field] for field in required_fields]
        original_response = await _invoke_route(target_func, args)

        if isinstance(original_response, dict) and original_response.get("success") is True:
            return _build_wrapper_response(
                system=system,
                status="success",
                data=original_response,
                error=None,
            )

        return _build_wrapper_response(
            system=system,
            status="failed",
            data=original_response,
            error=original_response.get("error") if isinstance(original_response, dict) else {
                "type": "UnknownError",
                "message": "Tool returned a non-dict response",
            },
        )

    except Exception as exc:
        logger.exception("Unhandled exception in green_mcp_tool")
        return _build_wrapper_response(
            system=system,
            status="exception",
            data=None,
            error={
                "type": type(exc).__name__,
                "message": str(exc),
            },
        )


tool = green_mcp_tool

# if __name__ == "__main__":
    # import asyncio

    # Example test request for OpsConsole payload (full sequential validation flow)
    # test_request = {
    #     "billing_account_number": "87036980",
    #     "service_id": "ETH100-17595392",
    #     "dispatched_date": "2026-05-19",
    #     "customer_number": "3-A81228",
    #     "queue_name": "MACD - Green QCC",
    #     "customer_name": "MCKESSON CORP",
    #     "end_customer_name": "MCKESSON CORP",
    #     "end_customer_number": "3-A81228",
    #     "billing_account_name": "US ONCOLOGY",
    #     "title": "Billing Disconnects CDN Service(s)",
    #     "case_type": "Billing Disconnects",
    #     "status": "Research in Progress",
    #     "severity": "High",
    #     "priority": "Medium",
    #     "primary_contact_name": "Janelle Trowbridge",
    #     "primary_contact_phone": "+19189329598",
    #     "primary_contact_email": "janelle.gill@lumen.com",
    #     "secondary_contact_name": "",
    #     "secondary_contact_phone": "",
    #     "secondary_contact_email": "",
    #     "service_disconnect_reason": "Loss of end customer(s)",
    #     "disconnect_billing_stop_date": "2026-06-26",
    #     "notes_date": "2026-06-26",
    #     "loa_date": "",
    # }


    # result = asyncio.run(green_mcp_tool(test_request))
    # print(result)