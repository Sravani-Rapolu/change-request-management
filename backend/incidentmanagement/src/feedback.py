"""JSON feedback store for Incident Management.

Mirrors Change Management:
- POST /feedback      -> modify / submit (stores original + edited steps)
- POST /feedback-log  -> accept / reject (audit log only)
"""

from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .request_logging import LoggingRoute

_LOCK = threading.Lock()
_PROJECT_ROOT = Path(__file__).resolve().parents[1]
LOGS_DIR = _PROJECT_ROOT / "logs"
SUBMIT_STORE_PATH = LOGS_DIR / "incident_feedback_submit.json"
LOG_STORE_PATH = LOGS_DIR / "incident_feedback_log.json"

router = APIRouter(prefix="/incident-management", tags=["Incident Management"], route_class=LoggingRoute)


def persist_incident_feedback(entry: dict[str, Any], path: Path) -> dict[str, Any]:
    record = {
        "id": str(uuid.uuid4()),
        "logged_at": datetime.now(timezone.utc).isoformat(),
        **entry,
    }
    path.parent.mkdir(parents=True, exist_ok=True)

    with _LOCK:
        entries: list[Any] = []
        if path.exists():
            raw = path.read_text(encoding="utf-8").strip()
            if raw:
                try:
                    loaded = json.loads(raw)
                    if isinstance(loaded, list):
                        entries = loaded
                except json.JSONDecodeError:
                    entries = []
        entries.append(record)
        path.write_text(json.dumps(entries, indent=2, ensure_ascii=True), encoding="utf-8")

    return record


class IncidentFeedbackRequest(BaseModel):
    action: Literal["accept", "modify", "reject"]
    input_type: Optional[str] = ""
    incident_input: Optional[str] = ""
    feedback: Optional[str] = ""
    rating: Optional[int] = 0
    recommendation: Optional[List[str]] = None
    original_recommendation: Optional[List[str]] = None
    modified_steps: Optional[str] = ""
    ticket: Optional[Dict[str, str]] = None


class IncidentFeedbackResponse(BaseModel):
    status: str
    action: str
    id: str
    logged_at: str
    store_path: str


def _store(payload: IncidentFeedbackRequest, source: str, path: Path) -> IncidentFeedbackResponse:
    record = persist_incident_feedback(
        {
            "source": source,
            "action": payload.action,
            "input_type": payload.input_type,
            "incident_input": payload.incident_input,
            "feedback": (payload.feedback or "").strip(),
            "rating": payload.rating or 0,
            "recommendation": payload.recommendation or [],
            "original_recommendation": payload.original_recommendation or [],
            "modified_steps": (payload.modified_steps or "").strip(),
            "ticket": payload.ticket or {},
        },
        path,
    )
    return IncidentFeedbackResponse(
        status="logged",
        action=payload.action,
        id=record["id"],
        logged_at=record["logged_at"],
        store_path=str(path),
    )


@router.post("/feedback", response_model=IncidentFeedbackResponse)
def submit_incident_feedback(payload: IncidentFeedbackRequest) -> IncidentFeedbackResponse:
    """Submit/modify: capture original recommendation plus engineer edits."""
    if payload.action != "modify":
        raise HTTPException(
            status_code=400,
            detail="Only modify is supported on /feedback. Use /feedback-log for accept and reject.",
        )
    if not (payload.modified_steps or "").strip():
        raise HTTPException(status_code=400, detail="Modified steps are required.")
    return _store(payload, source="incident-feedback-submit", path=SUBMIT_STORE_PATH)


@router.post("/feedback-log", response_model=IncidentFeedbackResponse)
def log_incident_feedback(payload: IncidentFeedbackRequest) -> IncidentFeedbackResponse:
    """Log accept/reject without changing the recommendation."""
    action = payload.action
    if action not in {"accept", "reject"}:
        raise HTTPException(
            status_code=400,
            detail="Only accept and reject are supported on /feedback-log. Use /feedback for modify.",
        )
    if action == "reject" and not (payload.feedback or "").strip():
        raise HTTPException(status_code=400, detail="Rejection feedback is required.")
    return _store(payload, source="incident-feedback-log", path=LOG_STORE_PATH)
