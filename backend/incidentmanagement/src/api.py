from __future__ import annotations

import json
import logging
import os
import time
from typing import Dict, List, Literal

from fastapi import APIRouter, FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .classify_source import classify_incident_source, classify_source_by_text, find_ipcenter_reference_record
from .config import DEFAULT_MODEL_PATH, IPCENTER_MODEL_PATH
from .feedback import router as feedback_router
from .llm import build_generation_prompt, generate_with_llm
from .predict import detect_input_type, find_similar_cases, load_model, recommend
from . import ar_client
from . import config
from . import vector_search
from .request_logging import LoggingRoute, SLOW_REQUEST_LOG_THRESHOLD_SEC

LOGGER = logging.getLogger("workflow_recommender")
AUDIT_LOGGER = logging.getLogger("workflow_recommender.audit")
_SLOW_REQUEST_LOG_THRESHOLD_SEC = SLOW_REQUEST_LOG_THRESHOLD_SEC
_AUTO_SOURCE_MIN_CONFIDENCE = 0.55

router = APIRouter(prefix="/incident-management", tags=["Incident Management"], route_class=LoggingRoute)
ipcenter_router = APIRouter(
    prefix="/incident-management/ipcenter", tags=["Incident Management"], route_class=LoggingRoute
)


app = FastAPI(title="Incident Workflow Recommender", version="0.1.0")


@app.on_event("startup")
def _warmup() -> None:
    """Preload expensive resources so the first request isn't penalised."""
    if not config.LOCAL_VECTOR_SEARCH_ENABLED:
        return
    try:
        from .embeddings import _get_local_embedder
        _get_local_embedder()
    except Exception:
        pass  # Non-fatal; will retry lazily on first request.


# ---------------------------------------------------------------------------
# In-process model cache — avoids joblib.load on every request.
# Keyed by model path so multiple models (e.g. Remedy + IPCenter) can be
# cached simultaneously. Each entry is invalidated automatically when its
# model file on disk changes (detected by comparing the file's mtime).
# ---------------------------------------------------------------------------
_model_cache: dict[str, dict] = {}


def _get_model_bundle(model_path: str):
    """Return the cached model bundle, reloading only when the file changes."""
    try:
        mtime = os.path.getmtime(model_path)
    except OSError:
        raise FileNotFoundError(f"Model file not found: {model_path}")

    cached = _model_cache.get(model_path)
    if cached is not None and cached["mtime"] == mtime:
        return cached["bundle"]

    bundle = load_model(model_path)
    _model_cache[model_path] = {"bundle": bundle, "mtime": mtime}
    return bundle


def _llm_min_confidence() -> float:
    raw = os.getenv("LLM_MIN_CONFIDENCE", "0.55").strip()
    try:
        value = float(raw)
    except ValueError:
        value = 0.55
    return max(0.0, min(1.0, value))


def _llm_fallback_on_error() -> bool:
    raw = os.getenv("LLM_FALLBACK_ON_ERROR", "true").strip().lower()
    return raw in {"1", "true", "yes", "y", "on"}


def _evidence_adjusted_confidence(
    llm_confidence: float,
    workflow: str,
    similar: List[RetrievedCaseResponse] | List,
) -> float:
    """Add bounded historical similarity support to raw LLM confidence."""
    base = max(0.0, min(1.0, float(llm_confidence)))
    matching_similarity = max(
        (
            float(case.similarity)
            for case in similar
            if getattr(case, "workflow", "") == workflow
        ),
        default=0.0,
    )
    # Historical evidence can increase confidence, but cannot override the
    # model's uncertainty or contribute more than 25% of the remaining range.
    uplift = 0.25 * max(0.0, min(1.0, matching_similarity)) * (1.0 - base)
    return round(min(1.0, base + uplift), 4)


def _audit_log(payload: dict) -> None:
    AUDIT_LOGGER.info(json.dumps(payload, ensure_ascii=True))


class AdvancedSearchFilters(BaseModel):
    """Narrows /recommend and /recommend/generate similar-case retrieval.

    Each field accepts multiple comma-separated-style values (OR'd together);
    fields with values are AND'd together with the primary text/incident input.
    """

    assignment_group: List[str] = Field(default_factory=list)
    ci: List[str] = Field(default_factory=list)
    customer_name: List[str] = Field(default_factory=list)

    def to_filter_dict(self) -> Dict[str, List[str]]:
        return {
            "assigned_group": [v for v in self.assignment_group if v and v.strip()],
            "ci": [v for v in self.ci if v and v.strip()],
            "customer_organization": [v for v in self.customer_name if v and v.strip()],
        }


def _parse_csv_param(value: str | None) -> List[str]:
    if not value:
        return []
    return [part.strip() for part in value.split(",") if part.strip()]


class RecommendationRequest(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "ticket": {
                    "Short_Description": "Unable to connect to VPN from remote network",
                    "Detailed_Description": "User reports MFA succeeds but VPN tunnel drops immediately.",
                    "Description": "Investigate access and network path for remote VPN issue.",
                    "Service_Type": "User Service Restoration",
                    "Work_Log_Type": "13500",
                },
                "top_k": 3,
                "retrieval_mode": "auto",
                "retrieved_case_mode": "selected",
            }
        }
    )
    ticket: Dict[str, str] = Field(
        ..., description="Ticket fields as key-value pairs, e.g., short_description/description/priority"
    )
    top_k: int = Field(3, ge=1, le=10)
    retrieval_mode: Literal["auto", "faiss", "tfidf", "databricks"] = Field(
        "auto",
        description="Controls which similar-case retrieval strategy is used for /recommend/generate.",
    )
    retrieved_case_mode: Literal["full", "selected", "minimal"] = Field(
        "selected",
        description="Controls how much of each retrieved historical case is returned in the response.",
    )
    filters: AdvancedSearchFilters | None = Field(
        None,
        description="Advanced search: narrow similar-case retrieval by assignment group / CI / customer name.",
    )


class RecommendationItem(BaseModel):
    workflow: str
    confidence: float


class RecommendationResponse(BaseModel):
    best_workflow: str
    recommendations: List[RecommendationItem]


class RetrievedCaseResponse(BaseModel):
    workflow: str
    similarity: float
    record: Dict[str, str] | None = None
    source: str = ""


class GeneratedRecommendationResponse(BaseModel):
    best_workflow: str
    confidence: float
    incident_summary: str
    rationale: str
    next_steps: List[str]
    detailed_resolution_steps: List[str]
    needs_human_review: bool
    fallback_applied: bool
    decision_source: str
    llm_confidence: float
    model_recommendations: List[RecommendationItem]
    retrieved_cases: List[RetrievedCaseResponse]
    filters_applied: Dict[str, List[str]] = Field(default_factory=dict)


class AutoGeneratedRecommendationResponse(GeneratedRecommendationResponse):
    source: Literal["Remedy", "IPCenter"]
    source_confidence: float
    source_method: Literal["reference_lookup", "pattern", "text_similarity"]
    source_verified: bool
    source_similarity_scores: Dict[str, float] | None = None


def _project_record(record: Dict[str, str] | None, mode: str) -> Dict[str, str] | None:
    if not record or mode == "minimal":
        return None

    if mode == "full":
        return record

    selected_fields = [
        # HPD-style fields
        "Work_Log_ID",
        "Incident_Number",
        "Assigned_Group",
        "Short_Description",
        "Detailed_Description",
        "Description",
        "Service_Type",
        "Work_Log_Type",
        "Customer_Organization",
        "Company",
        "Assigned_Support_Organization",
        "Assigned_Support_Company",
        "CI",
        "HPD_CI",
        # Remedy-style fields
        "Incident ID*+",
        "Company*+",
        "Summary*",
        "Priority*",
        "Status*",
        "Assigned Group*+",
        "Assignee+",
        "Submit Date",
        "Last Modified Date",
        "record_id", "source_system", "incident_number", "ipradar_id",
        "description", "log_entry", "assigned_group", "priority", "company", "updated_at", "ci",
        "IPim_ID", "IPradar_ID", "IPradar_Description", "LogEntry",
        "IPradar_Department", "IPRadar_Priority", "IPRadar_Client",
    ]
    projected = {key: value for key, value in record.items() if key in selected_fields}
    if projected:
        return projected

    # If none of the curated fields exist, return a tiny fallback preview.
    fallback_keys = list(record.keys())[:8]
    return {key: record[key] for key in fallback_keys}


def _first_nonempty(*values: str) -> str:
    for v in values:
        if v and str(v).strip():
            return str(v).strip()
    return ""


def _incident_summary(ticket: Dict[str, str], similar: List[RetrievedCaseResponse] | List) -> str:
    # Prefer explicit user input fields.
    from_ticket = _first_nonempty(
        ticket.get("summary"),
        ticket.get("Summary*"),
        ticket.get("short_description"),
        ticket.get("Short_Description"),
        ticket.get("detailed_description"),
        ticket.get("Detailed_Description"),
        ticket.get("description"),
        ticket.get("Description"),
        ticket.get("IPradar_Description"),
        ticket.get("LogEntry"),
        ticket.get("log_entry"),
    )
    if from_ticket:
        return from_ticket

    # Fall back to the most similar retrieved case record fields.
    if similar:
        rec = getattr(similar[0], "record", None)
        if isinstance(rec, dict):
            from_rec = _first_nonempty(
                rec.get("Summary*"),
                rec.get("Short_Description"),
                rec.get("Detailed_Description"),
                rec.get("Description"),
                rec.get("description"),
                rec.get("IPradar_Description"),
            )
            if from_rec:
                return from_rec

        txt = getattr(similar[0], "text", "")
        if txt:
            return str(txt)

    incident_number = _first_nonempty(
        ticket.get("incident_number"),
        ticket.get("Incident_Number"),
        ticket.get("Incident ID*+"),
    )
    if incident_number:
        return f"Incident {incident_number}"
    return "Incident details unavailable"


@router.get("/health")
def health() -> dict:
    return {"status": "ok"}


def _databricks_enabled(source: str) -> bool:
    return config.USE_DATABRICKS_VECTOR_SEARCH and vector_search.is_configured(source)


def _lookup_ipcenter_ticket(incident_number: str, bundle: dict | None) -> Dict[str, str]:
    lookup_error = None
    if _databricks_enabled("IPCenter"):
        try:
            record = vector_search.find_incident_record(incident_number, "IPCenter")
            if record:
                return record
        except Exception as exc:
            lookup_error = exc
            LOGGER.warning("IPCenter lookup failed for %s: %s", incident_number, exc)
    record = find_ipcenter_reference_record(incident_number, (bundle or {}).get("reference_records"))
    if record:
        return dict(record)
    if lookup_error:
        raise HTTPException(status_code=502, detail="IPCenter index lookup failed and no local record is available.") from lookup_error
    raise HTTPException(
        status_code=404,
        detail=f"IPCenter incident '{incident_number}' is not available in the index or local records; it may not have synced yet.",
    )


def _hydrate_ipcenter_ticket(ticket: Dict[str, str], bundle: dict) -> Dict[str, str]:
    text_keys = ("IPradar_Description", "LogEntry", "description", "log_entry", "summary", "detailed_description", "search_text")
    if any(str(ticket.get(key, "")).strip() for key in text_keys):
        return ticket
    incident = _first_nonempty(ticket.get("IPim_ID"), ticket.get("IPradar_ID"), ticket.get("incident_number"), ticket.get("ipradar_id"))
    if incident:
        return {**ticket, **_lookup_ipcenter_ticket(incident, bundle)}
    return ticket


def _recommend_workflow(payload: RecommendationRequest, model_path) -> RecommendationResponse:
    t_start = time.monotonic()
    try:
        model_bundle = _get_model_bundle(str(model_path))
    except FileNotFoundError as exc:
        LOGGER.error("Model file not found at '%s'", model_path, exc_info=True)
        raise HTTPException(status_code=400, detail="Model not found. Train the model first.") from exc

    ticket = _hydrate_ipcenter_ticket(payload.ticket, model_bundle) if model_path == IPCENTER_MODEL_PATH else payload.ticket
    text_columns = model_bundle.get("text_columns", [])
    reference_records = model_bundle.get("reference_records")
    input_type = detect_input_type(ticket, text_columns, reference_records)
    filter_dict = payload.filters.to_filter_dict() if payload.filters else None

    try:
        best, top = recommend(ticket, model_bundle, payload.top_k)
        t_retrieval_start = time.monotonic()
        similar = find_similar_cases(
            ticket,
            model_bundle,
            top_n=payload.top_k,
            retrieval_mode=payload.retrieval_mode,
            filters=filter_dict,
            source="IPCenter" if model_path == IPCENTER_MODEL_PATH else "Remedy",
        )
        retrieval_sec = time.monotonic() - t_retrieval_start
        if retrieval_sec > _SLOW_REQUEST_LOG_THRESHOLD_SEC:
            LOGGER.warning(
                "Similar-case retrieval took %.3fs (retrieval_mode=%s)", retrieval_sec, payload.retrieval_mode
            )
    except ValueError as exc:
        LOGGER.warning("Recommendation input validation failed after %.3fs: %s", time.monotonic() - t_start, exc)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        LOGGER.error(
            "Unexpected error during recommendation after %.3fs: %s", time.monotonic() - t_start, exc, exc_info=True
        )
        raise

    _audit_log(
        {
            "event": "workflow_recommendation",
            "input_type": input_type,
            "ticket": payload.ticket,
            "candidates": [{"workflow": r.workflow, "confidence": r.confidence} for r in top],
            "retrieved_similar_chunks": [
                {
                    "workflow": s.workflow,
                    "similarity": s.similarity,
                    "text": s.text[:300],
                    "record": s.record,
                    "source": s.source,
                }
                for s in similar
            ],
            "top_k": payload.top_k,
            "retrieval_mode": payload.retrieval_mode,
        }
    )

    return RecommendationResponse(
        best_workflow=best,
        recommendations=[RecommendationItem(workflow=r.workflow, confidence=r.confidence) for r in top],
    )


@router.post("/recommend", response_model=RecommendationResponse)
def recommend_workflow(payload: RecommendationRequest) -> RecommendationResponse:
    return _recommend_workflow(payload, DEFAULT_MODEL_PATH)


@ipcenter_router.post(
    "/recommend",
    response_model=RecommendationResponse,
    summary="Recommend a workflow using the IPCenter model",
    openapi_extra={
        "requestBody": {
            "content": {
                "application/json": {
                    "example": {
                        "ticket": {
                            "IPradar_Description": "VMware HostSystem status is warning, failover event detected",
                            "LogEntry": "Alert cleared after host reconnected to vCenter.",
                            "IPRadar_Priority": "P2",
                            "IPRadar_Client": "Arterra",
                        },
                        "top_k": 3,
                    }
                }
            }
        }
    },
)
def recommend_workflow_ipcenter(payload: RecommendationRequest) -> RecommendationResponse:
    """Classifier recommendation using the IPCenter model and source-specific
    retrieval backend. Use IPCenter ticket fields in `ticket`, e.g.
    `IPradar_Description`, `LogEntry` (text) and `IPRadar_Priority`, `IPRadar_Client`
    (used as retrieval metadata). Returns the same shape as `/incident-management/recommend`.
    """
    return _recommend_workflow(payload, IPCENTER_MODEL_PATH)


@router.post("/recommend/generate", response_model=GeneratedRecommendationResponse)
def recommend_workflow_generated(payload: RecommendationRequest) -> GeneratedRecommendationResponse:
    filter_dict = payload.filters.to_filter_dict() if payload.filters else None
    return _build_generated_recommendation(
        payload.ticket, payload.top_k, payload.retrieval_mode, payload.retrieved_case_mode, filter_dict,
        model_path=DEFAULT_MODEL_PATH,
    )


@ipcenter_router.post(
    "/recommend/generate",
    response_model=GeneratedRecommendationResponse,
    summary="LLM-grounded workflow recommendation using the IPCenter model",
    openapi_extra={
        "requestBody": {
            "content": {
                "application/json": {
                    "example": {
                        "ticket": {
                            "IPradar_Description": "VMware HostSystem status is warning, failover event detected",
                            "LogEntry": "Alert cleared after host reconnected to vCenter.",
                            "IPRadar_Priority": "P2",
                            "IPRadar_Client": "Arterra",
                        },
                        "top_k": 3,
                        "retrieval_mode": "auto",
                        "retrieved_case_mode": "selected",
                    }
                }
            }
        }
    },
)
def recommend_workflow_generated_ipcenter(payload: RecommendationRequest) -> GeneratedRecommendationResponse:
    """IPCenter equivalent of `/incident-management/recommend/generate`: classifier
    candidates + similar historical IPCenter tickets are passed to the LLM to
    generate a rationale, next steps, and a human-review signal. Target label is
    `IPradar_Department` (IPCenter's equivalent of Remedy's `Assigned_Group`).
    """
    filter_dict = payload.filters.to_filter_dict() if payload.filters else None
    return _build_generated_recommendation(
        payload.ticket, payload.top_k, payload.retrieval_mode, payload.retrieved_case_mode, filter_dict,
        model_path=IPCENTER_MODEL_PATH,
    )


class IncidentSourceResponse(BaseModel):
    incident_number: str | None = None
    input_text: str | None = None
    source: Literal["Remedy", "IPCenter", "Unknown"]
    confidence: float
    method: Literal["reference_lookup", "pattern", "text_similarity", "unknown"]
    verified: bool
    similarity_scores: Dict[str, float] | None = None


@router.get("/incident/source", response_model=IncidentSourceResponse)
def classify_incident_source_endpoint(
    incident_number: str | None = None,
    summary: str | None = None,
    detailed_description: str | None = None,
) -> IncidentSourceResponse:
    """Classify whether an incident belongs to Remedy or IPCenter.

    Accepts any one of `incident_number`, `summary`, or `detailed_description`
    (all optional query params) — at least one is required.

    When `summary` and/or `detailed_description` are supplied, they take
    precedence: the text's best semantic similarity is compared against each
    model's historical corpus and the stronger match wins, with `confidence`
    reflecting how dominant that match was. Remedy is scored against the
    real-time source-specific Databricks Vector Search indexes when configured,
    with local scoring as a fallback.

    Otherwise classifies by `incident_number`: Remedy is checked via an exact
    lookup against the real-time Databricks index when configured (falling
    back to the local reference records while the index backfills), IPCenter
    via its own index/local reference records, then falls back to the Remedy
    "INC<digits>" vs. IPCenter plain-numeric naming convention when the number
    isn't found in either dataset.
    """

    incident_number = (incident_number or "").strip()
    text_input = _first_nonempty(summary or "", detailed_description or "")
    if not incident_number and not text_input:
        raise HTTPException(
            status_code=400,
            detail="At least one of incident_number, summary, or detailed_description is required.",
        )

    def _bundle(model_path):
        try:
            return _get_model_bundle(str(model_path))
        except FileNotFoundError:
            return None

    remedy_bundle = _bundle(DEFAULT_MODEL_PATH)
    ipcenter_bundle = _bundle(IPCENTER_MODEL_PATH)

    use_databricks = _databricks_enabled("Remedy")
    remedy_exists_fn = vector_search.incident_number_exists if use_databricks else None
    remedy_score_fn = vector_search.best_similarity_score if use_databricks else None
    ipcenter_exists_fn = (lambda value: vector_search.incident_number_exists(value, "IPCenter")) if _databricks_enabled("IPCenter") else None
    ipcenter_score_fn = (lambda value: vector_search.best_similarity_score(value, "IPCenter")) if _databricks_enabled("IPCenter") else None

    if text_input:
        result = classify_source_by_text(
            text_input,
            remedy_bundle=remedy_bundle,
            ipcenter_bundle=ipcenter_bundle,
            remedy_score_fn=remedy_score_fn,
            ipcenter_score_fn=ipcenter_score_fn,
        )
        return IncidentSourceResponse(
            incident_number=incident_number or None,
            input_text=text_input,
            source=result.source,
            confidence=result.confidence,
            method=result.method,
            verified=result.verified,
            similarity_scores=result.similarity_scores,
        )

    result = classify_incident_source(
        incident_number,
        remedy_reference_records=(remedy_bundle or {}).get("reference_records"),
        ipcenter_reference_records=(ipcenter_bundle or {}).get("reference_records"),
        remedy_exists_fn=remedy_exists_fn,
        ipcenter_exists_fn=ipcenter_exists_fn,
    )
    return IncidentSourceResponse(
        incident_number=result.input_value,
        source=result.source,
        confidence=result.confidence,
        method=result.method,
        verified=result.verified,
    )


@router.post(
    "/recommend/generate/auto",
    response_model=AutoGeneratedRecommendationResponse,
    summary="Classify the incident source and generate a recommendation",
)
def recommend_workflow_generated_auto(
    payload: RecommendationRequest,
) -> AutoGeneratedRecommendationResponse:
    t_auto_start = time.monotonic()
    ticket = payload.ticket
    incident_number = _first_nonempty(
        ticket.get("incident_number", ""),
        ticket.get("Incident_Number", ""),
        ticket.get("Incident ID*+", ""),
        ticket.get("IPim_ID", ""),
        ticket.get("IPradar_ID", ""),
        ticket.get("ipradar_id", ""),
    )
    summary = _first_nonempty(
        ticket.get("summary", ""),
        ticket.get("Summary*", ""),
        ticket.get("Short_Description", ""),
        ticket.get("short_description", ""),
        ticket.get("IPradar_Description", ""),
    )
    detailed_description = _first_nonempty(
        ticket.get("detailed_description", ""),
        ticket.get("Detailed_Description", ""),
        ticket.get("Description", ""),
        ticket.get("description", ""),
        ticket.get("LogEntry", ""),
        ticket.get("log_entry", ""),
    )
    try:
        classification = classify_incident_source_endpoint(
            incident_number=incident_number or None,
            summary=summary or None,
            detailed_description=detailed_description or None,
        )
    except Exception as exc:
        LOGGER.error(
            "auto_checkpoint step=classification_failed elapsed=%.3fs: %s",
            time.monotonic() - t_auto_start, exc, exc_info=True,
        )
        raise
    LOGGER.info(
        "auto_checkpoint step=classified elapsed=%.3fs source=%s confidence=%s method=%s",
        time.monotonic() - t_auto_start, classification.source, classification.confidence, classification.method,
    )

    if classification.source == "Unknown" or classification.confidence < _AUTO_SOURCE_MIN_CONFIDENCE:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "Incident source is unknown or ambiguous; select Remedy or IPCenter and retry.",
                "source": classification.source,
                "confidence": classification.confidence,
                "method": classification.method,
                "verified": classification.verified,
                "similarity_scores": classification.similarity_scores,
                "requires_source_selection": True,
            },
        )

    model_path = DEFAULT_MODEL_PATH if classification.source == "Remedy" else IPCENTER_MODEL_PATH
    filters = payload.filters.to_filter_dict() if payload.filters else None
    recommendation = _build_generated_recommendation(
        payload.ticket,
        payload.top_k,
        payload.retrieval_mode,
        payload.retrieved_case_mode,
        filters,
        model_path=model_path,
    )
    LOGGER.info("auto_checkpoint step=generation_completed elapsed=%.3fs", time.monotonic() - t_auto_start)
    return AutoGeneratedRecommendationResponse(
        **recommendation.model_dump(),
        source=classification.source,
        source_confidence=classification.confidence,
        source_method=classification.method,
        source_verified=classification.verified,
        source_similarity_scores=classification.similarity_scores,
    )


@router.get("/incident/{incident_number}/recommend", response_model=GeneratedRecommendationResponse)
def recommend_workflow_for_incident(
    incident_number: str,
    top_k: int = 3,
    retrieval_mode: Literal["auto", "faiss", "tfidf", "databricks"] = "auto",
    retrieved_case_mode: Literal["full", "selected", "minimal"] = "selected",
    assignment_group: str | None = None,
    ci: str | None = None,
    customer_name: str | None = None,
) -> GeneratedRecommendationResponse:
    """Look up an incident by number — from the Remedy AR System API when it
    matches Remedy's naming convention/reference data, or from IPCenter's local
    index or local historical records when it matches IPCenter's — then
    generate a workflow recommendation for it (same output
    shape as /recommend/generate).

    assignment_group / ci / customer_name accept comma-separated values and
    narrow the similar-incidents retrieval (advanced search), same as /recommend/generate.
    """
    incident_number = incident_number.strip()
    if not incident_number:
        raise HTTPException(status_code=400, detail="incident_number is required")

    def _bundle(model_path):
        try:
            return _get_model_bundle(str(model_path))
        except FileNotFoundError:
            return None

    remedy_bundle = _bundle(DEFAULT_MODEL_PATH)
    ipcenter_bundle = _bundle(IPCENTER_MODEL_PATH)

    use_databricks = _databricks_enabled("Remedy")
    remedy_exists_fn = vector_search.incident_number_exists if use_databricks else None
    ipcenter_exists_fn = (lambda value: vector_search.incident_number_exists(value, "IPCenter")) if _databricks_enabled("IPCenter") else None

    classification = classify_incident_source(
        incident_number,
        remedy_reference_records=(remedy_bundle or {}).get("reference_records"),
        ipcenter_reference_records=(ipcenter_bundle or {}).get("reference_records"),
        remedy_exists_fn=remedy_exists_fn,
        ipcenter_exists_fn=ipcenter_exists_fn,
    )

    if classification.source == "Remedy":
        try:
            raw_incident = ar_client.get_incident_by_number(incident_number)
        except ValueError as exc:
            LOGGER.error("AR API lookup failed for incident '%s': %s", incident_number, exc, exc_info=True)
            raise HTTPException(
                status_code=502, detail=f"Failed to retrieve incident '{incident_number}' from AR API: {exc}"
            ) from exc
        ticket = ar_client.map_incident_to_ticket(raw_incident, incident_number)
        model_path = DEFAULT_MODEL_PATH

    elif classification.source == "IPCenter":
        ticket = _lookup_ipcenter_ticket(incident_number, ipcenter_bundle)
        model_path = IPCENTER_MODEL_PATH

    else:
        raise HTTPException(
            status_code=404,
            detail=f"Incident '{incident_number}' was not found in Remedy or IPCenter records.",
        )

    filter_dict = {
        "assigned_group": _parse_csv_param(assignment_group),
        "ci": _parse_csv_param(ci),
        "customer_organization": _parse_csv_param(customer_name),
    }
    return _build_generated_recommendation(
        ticket, top_k, retrieval_mode, retrieved_case_mode, filter_dict, model_path=model_path
    )


class WorkLogValues(BaseModel):
    """Field names match the Remedy HPD:WorkLog form exactly (spaces included)."""

    model_config = ConfigDict(populate_by_name=True)

    incident_number: str = Field(alias="Incident Number")
    submitter: str = Field(alias="Submitter")
    status: str = Field(default="Enabled", alias="Status")
    company: str | None = Field(default=None, alias="Company")
    view_access: str = Field(default="Public", alias="View Access")
    work_log_type: str = Field(default="General Information", alias="Work Log Type")
    description: str = Field(default="", alias="Description")
    detailed_description: str = Field(default="", alias="Detailed Description")


class CreateWorkLogRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    values: WorkLogValues


@router.post(
    "/incident/{incident_number}/worklog",
    summary="Create a Remedy HPD:WorkLog entry (QA environment only)",
)
def create_incident_worklog(incident_number: str, payload: CreateWorkLogRequest) -> Dict[str, object]:
    """POST a work log entry to the AR System REST API.

    Logs in via ``/api/jwt/login`` (AR_WORKLOG_* credentials) and uses the resulting
    JWT bearer token to call ``/api/arsys/v1/entry/HPD:WorkLog``. Only configured for
    development/nonprod (QA) — AR_WORKLOG_API_BASE_URL is intentionally unset in prod.
    """
    incident_number = incident_number.strip()
    if not incident_number:
        raise HTTPException(status_code=400, detail="incident_number is required")

    body = payload.model_dump(by_alias=True, exclude_none=True)
    try:
        result = ar_client.create_work_log(body)
    except ValueError as exc:
        LOGGER.error("AR WorkLog creation failed for incident '%s': %s", incident_number, exc, exc_info=True)
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"incident_number": incident_number, "result": result}


def _build_generated_recommendation(
    ticket: Dict[str, str],
    top_k: int,
    retrieval_mode: str,
    retrieved_case_mode: str,
    filters: Dict[str, List[str]] | None = None,
    model_path=DEFAULT_MODEL_PATH,
) -> GeneratedRecommendationResponse:
    t_start = time.monotonic()

    try:
        model_bundle = _get_model_bundle(str(model_path))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=400, detail="Model not found. Train the model first.") from exc
    t_model_loaded = time.monotonic()
    LOGGER.info("generation_checkpoint step=model_loaded elapsed=%.3fs model_path=%s", t_model_loaded - t_start, model_path)

    if model_path == IPCENTER_MODEL_PATH:
        ticket = _hydrate_ipcenter_ticket(ticket, model_bundle)
    text_columns = model_bundle.get("text_columns", [])
    reference_records = model_bundle.get("reference_records")
    input_type = detect_input_type(ticket, text_columns, reference_records)

    try:
        _, top = recommend(ticket, model_bundle, max(top_k, 5))
        t_classified = time.monotonic()
        LOGGER.info("generation_checkpoint step=classified elapsed=%.3fs", t_classified - t_model_loaded)
        similar = find_similar_cases(
            ticket,
            model_bundle,
            top_n=top_k,
            retrieval_mode=retrieval_mode,
            filters=filters,
            source="IPCenter" if model_path == IPCENTER_MODEL_PATH else "Remedy",
        )
        t_retrieved = time.monotonic()
        LOGGER.info("generation_checkpoint step=retrieved elapsed=%.3fs cases=%d", t_retrieved - t_classified, len(similar))
        prompt = build_generation_prompt(ticket, top, similar)
    except ValueError as exc:
        LOGGER.warning("Recommendation input validation failed after %.3fs: %s", time.monotonic() - t_start, exc)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        LOGGER.error(
            "Unexpected error during classification/retrieval after %.3fs: %s",
            time.monotonic() - t_start,
            exc,
            exc_info=True,
        )
        raise

    llm_error = None
    LOGGER.info("generation_checkpoint step=llm_call_started elapsed=%.3fs", time.monotonic() - t_start)
    try:
        generated = generate_with_llm(prompt)
        LOGGER.info("generation_checkpoint step=llm_call_completed elapsed=%.3fs", time.monotonic() - t_retrieved)
    except Exception as exc:
        llm_error = str(exc)
        LOGGER.error(
            "LLM generation failed after %.3fs: %s",
            time.monotonic() - t_retrieved,
            exc,
            exc_info=True,
        )
        if not _llm_fallback_on_error():
            raise HTTPException(status_code=500, detail=f"Generation failed: {exc}") from exc

        generated = type("_FallbackGenerated", (), {
            "best_workflow": "",
            "confidence": 0.0,
            "rationale": "",
            "next_steps": [],
            "needs_human_review": True,
        })()

    threshold = _llm_min_confidence()
    allowed_workflows = {candidate.workflow for candidate in top}
    llm_workflow = generated.best_workflow.strip()
    valid_llm_workflow = not llm_error and bool(llm_workflow) and llm_workflow in allowed_workflows
    fallback_applied = not valid_llm_workflow
    if llm_error:
        decision_source = "classifier_fallback_error"
    elif valid_llm_workflow and generated.confidence < threshold:
        decision_source = "llm_low_confidence"
    else:
        decision_source = "classifier_fallback" if fallback_applied else "llm"

    if fallback_applied:
        best_workflow = top[0].workflow
        confidence = top[0].confidence
        if llm_error:
            rationale = (
                "LLM generation failed; used classifier best candidate. "
                f"Error: {llm_error}"
            )
        elif llm_workflow and llm_workflow not in allowed_workflows:
            rationale = (
                f"LLM selected unsupported workflow '{llm_workflow}'; "
                "used classifier best candidate."
            )
        else:
            rationale = (
                f"LLM confidence ({generated.confidence:.4f}) below threshold ({threshold:.2f}); "
                "used classifier best candidate."
            )
        llm_next_steps = generated.next_steps if not llm_error else []
        llm_resolution_steps = getattr(generated, "detailed_resolution_steps", []) if not llm_error else []
        if llm_next_steps or llm_resolution_steps:
            next_steps = llm_next_steps or llm_resolution_steps
            detailed_resolution_steps = llm_resolution_steps or llm_next_steps
        else:
            next_steps = [
                "Route to suggested assignment group.",
                "Validate incident category and impact details.",
                "Request human triage confirmation before closure.",
            ]
            detailed_resolution_steps = [
                "Validate incident context by reviewing summary, detailed description, and recent activity.",
                f"Route incident to {best_workflow} and include relevant evidence from similar historical cases.",
                "Run service health checks and confirm whether alert condition is still active.",
                "Document findings, mitigation performed, and final closure notes in the ticket.",
            ]
        needs_human_review = True
    else:
        best_workflow = generated.best_workflow
        confidence = _evidence_adjusted_confidence(
            generated.confidence,
            best_workflow,
            similar,
        )
        rationale = generated.rationale
        next_steps = generated.next_steps
        detailed_resolution_steps = generated.detailed_resolution_steps or generated.next_steps
        needs_human_review = generated.needs_human_review or generated.confidence < threshold

    # Temporarily enforce human review on every generated response.
    needs_human_review = True

    t_llm_done = time.monotonic()

    # Emit a warning when the total request time exceeds the slow-request threshold.
    total_elapsed = t_llm_done - t_start
    if total_elapsed > _SLOW_REQUEST_LOG_THRESHOLD_SEC:
        LOGGER.warning(
            json.dumps({
                "event": "slow_request",
                "total_sec": round(total_elapsed, 4),
                "llm_sec": round(t_llm_done - t_retrieved, 4),
                "decision_source": decision_source,
                "fallback_applied": fallback_applied,
                "llm_error": llm_error,
            }, ensure_ascii=True)
        )

    incident_summary = generated.summary.strip() if getattr(generated, "summary", "").strip() else _incident_summary(ticket, similar)

    # Ensure we always provide detailed steps even if the model omits them.
    if not detailed_resolution_steps:
        detailed_resolution_steps = next_steps

    _audit_log(
        {
            "event": "workflow_recommendation_decision",
            "input_type": input_type,
            "timings_sec": {
                "model_load": round(t_model_loaded - t_start, 4),
                "classify": round(t_classified - t_model_loaded, 4),
                "retrieve": round(t_retrieved - t_classified, 4),
                "llm": round(t_llm_done - t_retrieved, 4),
                "total": round(t_llm_done - t_start, 4),
            },
            "threshold": threshold,
            "retrieval_mode": retrieval_mode,
            "prompt": prompt,
            "ticket": ticket,
            "candidates": [{"workflow": r.workflow, "confidence": r.confidence} for r in top],
            "retrieved_similar_chunks": [
                {
                    "workflow": s.workflow,
                    "similarity": s.similarity,
                    "text": s.text[:300],
                    "record": s.record,
                    "source": s.source,
                }
                for s in similar
            ],
            "llm_output": {
                "best_workflow": generated.best_workflow,
                "confidence": generated.confidence,
                "summary": getattr(generated, "summary", ""),
                "rationale": generated.rationale,
                "next_steps": generated.next_steps,
                "detailed_resolution_steps": getattr(generated, "detailed_resolution_steps", []),
                "needs_human_review": generated.needs_human_review,
                "error": llm_error,
            },
            "final_decision": {
                "best_workflow": best_workflow,
                "confidence": confidence,
                "incident_summary": incident_summary,
                "needs_human_review": needs_human_review,
                "fallback_applied": fallback_applied,
                "decision_source": decision_source,
            },
        }
    )

    return GeneratedRecommendationResponse(
        best_workflow=best_workflow,
        confidence=confidence,
        incident_summary=incident_summary,
        rationale=rationale,
        next_steps=next_steps,
        detailed_resolution_steps=detailed_resolution_steps,
        needs_human_review=needs_human_review,
        fallback_applied=fallback_applied,
        decision_source=decision_source,
        llm_confidence=generated.confidence,
        model_recommendations=[RecommendationItem(workflow=r.workflow, confidence=r.confidence) for r in top[:top_k]],
        retrieved_cases=[
            RetrievedCaseResponse(
                workflow=s.workflow,
                similarity=s.similarity,
                record=_project_record(s.record, retrieved_case_mode),
                source=s.source,
            )
            for s in similar
        ],
        filters_applied={k: v for k, v in (filters or {}).items() if v},
    )


app.include_router(router)
app.include_router(ipcenter_router)
app.include_router(feedback_router)
