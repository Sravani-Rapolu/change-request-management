"""MOP Generator — FastAPI Backend

This backend wraps the full RAG pipeline (Databricks Vector Search for Remedy and IPCentre,
LLM generation, and scoring) and exposes endpoints for the Operations Automation Portal UI.

Usage:
    1. Configure access to the managed Remedy and IPCentre Vector Search indexes.
    2. Install dependencies:
    pip install -r changemanagement/requirements.txt
    3. Configure AZURE_KEY_VAULT_URL and grant the application secret read access.
    4. Run:
       uvicorn mop_api:app --host 0.0.0.0 --port 8000 --reload
    5. Your React UI calls http://localhost:8000/change-management/generate-mop
"""

import os
import ssl
import sys
import threading
import importlib

# Must be set before any HuggingFace/requests/httpx import.
# Corporate proxies (e.g. Zscaler) use self-signed certs that cause
# CERTIFICATE_VERIFY_FAILED. These env vars tell every HTTP library to skip SSL.
os.environ["CURL_CA_BUNDLE"] = ""
os.environ["REQUESTS_CA_BUNDLE"] = ""
os.environ["HF_HUB_DISABLE_SSL_VERIFICATION"] = "1"
os.environ["PYTHONHTTPSVERIFY"] = "0"
os.environ["HF_HUB_OFFLINE"] = "1"  # Never contact HuggingFace — use local cache only
ssl._create_default_https_context = ssl._create_unverified_context

import re
import json
from io import BytesIO
from datetime import date, datetime, timezone
from typing import Any, Optional, Union
from pathlib import Path

import pandas as pd
from fastapi import APIRouter, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError
from databricks.vector_search.client import VectorSearchClient
from databricks.sdk import WorkspaceClient
from databricks.sdk.config import Config
from databricks.sdk.service.serving import ChatMessage, ChatMessageRole
from azure.identity import AzureCliCredential, AzureDeveloperCliCredential, ChainedTokenCredential, ManagedIdentityCredential
from azure.keyvault.secrets import SecretClient

# ═══════════════════════════════════════════════════════════════════════════════
# CONFIGURATION
# ═══════════════════════════════════════════════════════════════════════════════
BASE_DIR = Path(__file__).resolve().parent

# ipcentre_rag lives alongside src/ under the changemanagement root; make sure it's
# importable regardless of how this module is launched (run_server.py, uvicorn -m, etc.).
_CHANGE_MGMT_ROOT = BASE_DIR.parent
if str(_CHANGE_MGMT_ROOT) not in sys.path:
    sys.path.insert(0, str(_CHANGE_MGMT_ROOT))

if str(_CHANGE_MGMT_ROOT.parent) not in sys.path:
    sys.path.insert(0, str(_CHANGE_MGMT_ROOT.parent))
_change_config = importlib.import_module("changemanagement.src.config")

DATABRICKS_HOST = _change_config.DATABRICKS_HOST
DATABRICKS_TOKEN_SECRET_NAME = _change_config.DATABRICKS_TOKEN_SECRET_NAME
DATABRICKS_TOKEN_SECRET_NAMES = [DATABRICKS_TOKEN_SECRET_NAME]
IPCENTRE_VECTOR_SEARCH_ENDPOINT = _change_config.IPCENTRE_VECTOR_SEARCH_ENDPOINT
IPCENTRE_VECTOR_SEARCH_INDEX = _change_config.IPCENTRE_VECTOR_SEARCH_INDEX
AZURE_KEY_VAULT_URL = _change_config.AZURE_KEY_VAULT_URL
AZURE_MANAGED_IDENTITY_CLIENT_ID = _change_config.AZURE_MANAGED_IDENTITY_CLIENT_ID
LLM_MODEL = _change_config.LLM_MODEL
VECTOR_SEARCH_ENDPOINT = (
    os.environ.get("MOP_VECTOR_SEARCH_ENDPOINT", "").strip()
    or _change_config.REMEDY_VECTOR_SEARCH_ENDPOINT
)
VECTOR_SEARCH_INDEX = (
    os.environ.get("MOP_VECTOR_SEARCH_INDEX", "").strip()
    or _change_config.REMEDY_VECTOR_SEARCH_INDEX
)
VECTOR_SEARCH_COLUMNS = ["chunk_text", "section", "change_type", "change_id", "tool", "environment"]
FEEDBACK_LOG = Path(
    os.environ.get(
        "MOP_FEEDBACK_LOG",
        str(_CHANGE_MGMT_ROOT / "logs" / "remedy" / "mop_feedback_log.jsonl"),
    )
)
TOP_K = 6
MAX_CONTEXT_CHARS = 12000
FIREWALL_CHANGE_FORM_MAX_ROWS = 150
FIREWALL_CHANGE_FORM_MAX_CHARS = 8000
FIREWALL_CHANGE_FORM_MAX_COLUMNS = 10
FIREWALL_CHANGE_FORM_PRIORITY_KEYWORDS = (
    "source",
    "destination",
    "src",
    "dst",
    "ip",
    "host",
    "port",
    "protocol",
    "service",
    "rule",
    "policy",
    "zone",
    "interface",
    "action",
    "environment",
    "change",
    "crq",
)

# ═══════════════════════════════════════════════════════════════════════════════
# LAZY INITIALIZATION (loaded on first request)
# ═══════════════════════════════════════════════════════════════════════════════
vector_search_index = None
_initialized = False
_initialization_lock = threading.Lock()
_databricks_token: Optional[str] = None
_databricks_token_lock = threading.Lock()
# Process-wide Azure credential + Key Vault client, created once and reused by every request.
_keyvault_client: Optional[SecretClient] = None
_keyvault_client_lock = threading.Lock()
_databricks_client: Optional[WorkspaceClient] = None
_databricks_client_key: Optional[tuple] = None
_databricks_client_lock = threading.Lock()
PocInput = Union[str, list[str]]


def get_keyvault_client() -> SecretClient:
    """Return the shared SecretClient, creating the credential chain only once per process."""
    global _keyvault_client
    if _keyvault_client is not None:
        return _keyvault_client
    with _keyvault_client_lock:
        if _keyvault_client is None:
            credential = ChainedTokenCredential(
                ManagedIdentityCredential(client_id=AZURE_MANAGED_IDENTITY_CLIENT_ID),
                AzureDeveloperCliCredential(),
                AzureCliCredential(),
            )
            _keyvault_client = SecretClient(vault_url=AZURE_KEY_VAULT_URL, credential=credential)
        return _keyvault_client


def _ensure_initialized():
    """Connect to the managed Remedy index on first request."""
    global vector_search_index, _initialized
    if _initialized:
        return
    if not VECTOR_SEARCH_ENDPOINT or not VECTOR_SEARCH_INDEX:
        raise HTTPException(
            status_code=503,
            detail="Remedy Databricks Vector Search is not configured for this environment.",
        )
    with _initialization_lock:
        if _initialized:
            return
        client = VectorSearchClient(
            workspace_url=DATABRICKS_HOST,
            personal_access_token=_get_databricks_token(),
        )
        vector_search_index = client.get_index(
            endpoint_name=VECTOR_SEARCH_ENDPOINT,
            index_name=VECTOR_SEARCH_INDEX,
        )
        _initialized = True


print("Backend starting... (Vector Search indexes connect on first request)")


def _get_databricks_token() -> str:
    global _databricks_token
    if _databricks_token:
        return _databricks_token

    with _databricks_token_lock:
        if _databricks_token:
            return _databricks_token
        errors = []
        try:
            client = get_keyvault_client()
            for secret_name in DATABRICKS_TOKEN_SECRET_NAMES:
                try:
                    _databricks_token = client.get_secret(secret_name).value or ""
                except Exception as exc:
                    errors.append(f"{secret_name}: {exc}")
                    continue
                if _databricks_token:
                    break
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail=(
                    "Unable to retrieve the Databricks token from Azure Key Vault. "
                    "Verify the selected Change Management environment's vault, managed identity, "
                    "and Databricks token secret name."
                ),
            ) from exc
        if not _databricks_token:
            suffix = f" Tried secrets: {'; '.join(errors)}" if errors else ""
            raise HTTPException(status_code=500, detail=f"Databricks token secret is empty.{suffix}")
        return _databricks_token


def get_databricks_client() -> WorkspaceClient:
    """Return a shared WorkspaceClient; rebuilt only if host/token/timeout change."""
    global _databricks_client, _databricks_client_key
    token = _get_databricks_token()
    host = DATABRICKS_HOST
    if not token or not host:
        raise HTTPException(
            status_code=500,
            detail="Databricks is not configured. Verify the Change Management environment configuration.",
        )
    timeout_seconds = float(os.environ.get("DATABRICKS_TIMEOUT_SECONDS", "90"))
    key = (host, token, timeout_seconds)
    if _databricks_client is not None and _databricks_client_key == key:
        return _databricks_client
    with _databricks_client_lock:
        if _databricks_client is None or _databricks_client_key != key:
            _databricks_client = WorkspaceClient(
                config=Config(
                    host=host,
                    token=token,
                    http_timeout_seconds=timeout_seconds,
                    retry_timeout_seconds=int(timeout_seconds),
                )
            )
            _databricks_client_key = key
        return _databricks_client

# ═══════════════════════════════════════════════════════════════════════════════
# FASTAPI APP
# ═══════════════════════════════════════════════════════════════════════════════
app = FastAPI(title="MOP Generator API", version="1.0.0")
router = APIRouter(prefix="/change-management", tags=["Change Management"])

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ═══════════════════════════════════════════════════════════════════════════════
# REQUEST / RESPONSE MODELS
# ═══════════════════════════════════════════════════════════════════════════════
class MOPRequest(BaseModel):
    summary: str = Field(..., min_length=1)
    description: str = ""
    business_justification: Optional[str] = ""
    template: Optional[str] = None
    poc: Optional[PocInput] = ""
    to: Optional[PocInput] = None
    cc: Optional[PocInput] = None
    bcc: Optional[PocInput] = None
    change_type: Optional[str] = "General"
    change_form: Optional[dict[str, Any]] = None
    top_k: Optional[int] = TOP_K


class MOPFeedbackRequest(BaseModel):
    summary: str = Field(..., min_length=1)
    description: str = ""
    business_justification: Optional[str] = ""
    current_mop: str = Field(..., min_length=1)
    current_implementer_notes: Optional[str] = ""
    action: str = Field(..., min_length=1)
    feedback: Optional[str] = ""
    modified_mop: Optional[str] = ""
    rating: Optional[int] = 0
    template: Optional[str] = None
    poc: Optional[PocInput] = ""
    to: Optional[PocInput] = None
    cc: Optional[PocInput] = None
    bcc: Optional[PocInput] = None
    change_type: Optional[str] = "General"
    change_form: Optional[dict[str, Any]] = None
    manual_checklist: Optional[list[dict[str, Any]]] = None
    channel: Optional[str] = None
    top_k: Optional[int] = TOP_K


class ConfidenceResponse(BaseModel):
    score: float
    cosine_score: float
    label: str
    top_score: float
    avg_score: float
    section_diversity: int
    reasons: list[str]
    improvement_tips: list[str]


class StructureResponse(BaseModel):
    score: float
    sections_found: int
    sections_expected: int


class ValidationResponse(BaseModel):
    score: float
    checks: dict


class RetrievalMatchResponse(BaseModel):
    change_id: str
    score: float
    section: str
    change_type: str
    tool: str
    environment: str
    snippet: str


class AIReviewChecklistItemResponse(BaseModel):
    item: str
    status: str
    rationale: str


class MOPResponse(BaseModel):
    mop: str
    implementer_notes: str
    confidence: ConfidenceResponse
    structure: StructureResponse
    validation: ValidationResponse
    top_retrieval_matches: list[RetrievalMatchResponse]
    ai_review_checklist: list[AIReviewChecklistItemResponse]


class MOPFeedbackLogResponse(BaseModel):
    status: str
    action: str
    logged_at: str


def normalize_poc_values(poc: Optional[PocInput]) -> list[str]:
    if isinstance(poc, list):
        values = [str(item).strip() for item in poc if str(item).strip()]
    elif isinstance(poc, str):
        parts = re.split(r"[,;\n]+", poc)
        values = [part.strip() for part in parts if part.strip()]
    else:
        values = []

    # Deduplicate while preserving order.
    deduped = list(dict.fromkeys(values))
    return deduped


def _recipient_groups(request: Union[MOPRequest, MOPFeedbackRequest]) -> Optional[dict[str, list[str]]]:
    if all(getattr(request, name) is None for name in ("to", "cc", "bcc")):
        return None
    return {name: normalize_poc_values(getattr(request, name)) for name in ("to", "cc", "bcc")}


def _communication_recipients(recipients: Optional[dict[str, list[str]]]) -> str:
    if recipients is None:
        return ""
    return "\n".join(
        f"{name.capitalize()}: {'; '.join(recipients[name]) or 'None provided'}"
        for name in ("to", "cc", "bcc")
    )


def _recipient_instructions(recipients: Optional[dict[str, list[str]]]) -> str:
    lines = _communication_recipients(recipients)
    if not lines:
        return ""
    return (
        "Communication Plan Recipients (authoritative user input):\n"
        f"{lines}\n"
        "Keep To, Cc, and Bcc separate and use only these recipients in their entered roles. "
        "Do not replace, combine, or populate them from Point of Contact, historical examples, "
        "templates, or a previous MOP. Empty groups must remain None provided."
    )


def build_change_query(
    summary: str,
    description: str,
    poc_values: list[str],
    change_type: str = "General",
    template: Optional[str] = None,
    change_form_excerpt: str = "",
    recipients: Optional[dict[str, list[str]]] = None,
) -> str:
    poc_display = "; ".join(poc_values) if poc_values else "Not specified"
    query_text = f"""Change Summary: {summary}

{description}

Point of Contact: {poc_display}
Change Type: {change_type}
Template Preference: {template if template and template.strip() else 'General'}"""

    excerpt = (change_form_excerpt or "").strip()
    if excerpt:
        query_text += f"""

Firewall Change Form (Excel Extract):
{excerpt}"""

    instructions = _recipient_instructions(recipients)
    if instructions:
        query_text += f"\n\n{instructions}"
    return query_text


def _parse_optional_int(value: Any, default: int) -> int:
    if value is None:
        return default
    try:
        parsed = int(str(value).strip())
        return parsed if parsed > 0 else default
    except Exception:
        return default


def _normalize_form_poc(form_value: Any) -> PocInput:
    if form_value is None:
        return ""
    raw = str(form_value).strip()
    if not raw:
        return ""

    if raw.startswith("["):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(item) for item in parsed]
        except Exception:
            pass
    return raw


def _parse_change_form_json(form_value: Any) -> Optional[dict[str, Any]]:
    if form_value is None:
        return None
    raw = str(form_value).strip()
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        return None
    return None


async def _extract_change_form_excerpt(change_form_file: UploadFile) -> str:
    filename = (change_form_file.filename or "").strip()
    if not filename:
        return ""

    lower_name = filename.lower()
    if not (lower_name.endswith(".xlsx") or lower_name.endswith(".xls")):
        raise HTTPException(status_code=400, detail="Change Form must be an Excel file (.xlsx or .xls).")

    file_bytes = await change_form_file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded Change Form is empty.")

    # Encrypted/sensitivity-labelled or password-protected .xlsx files are OLE2
    # containers instead of zip archives and cannot be parsed by pandas.
    if lower_name.endswith(".xlsx") and file_bytes[:4] == b"\xd0\xcf\x11\xe0":
        raise HTTPException(
            status_code=400,
            detail=(
                "Unable to read Change Form Excel file: the file appears to be encrypted, password-protected "
                "or sensitivity-labelled. Remove the protection/label or paste the rule details into Change Body."
            ),
        )

    try:
        workbook = pd.read_excel(BytesIO(file_bytes), sheet_name=None, dtype=str)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to read Change Form Excel file: {exc}") from exc

    lines: list[str] = []
    for sheet_name, frame in workbook.items():
        if frame is None or frame.empty:
            continue
        clean = frame.fillna("").astype(str)
        lines.append(f"[Sheet: {sheet_name}]")

        headers = [str(col).strip() for col in clean.columns.tolist() if str(col).strip()]
        if not headers:
            continue

        lowered_headers = [header.lower() for header in headers]
        priority_columns = [
            headers[idx]
            for idx, lowered in enumerate(lowered_headers)
            if any(keyword in lowered for keyword in FIREWALL_CHANGE_FORM_PRIORITY_KEYWORDS)
        ]
        fallback_columns = [header for header in headers if header not in priority_columns]
        selected_columns = (priority_columns + fallback_columns)[:FIREWALL_CHANGE_FORM_MAX_COLUMNS]

        lines.append("Columns: " + " | ".join(selected_columns))

        working = clean[selected_columns].head(FIREWALL_CHANGE_FORM_MAX_ROWS)
        emitted_rows = 0
        for _, row in working.iterrows():
            row_entries = []
            for col in selected_columns:
                value = str(row.get(col, "")).strip()
                if value:
                    row_entries.append(f"{col}: {value}")
            # Single-value rows are kept: change forms often list extra source/destination IPs one per row.
            if row_entries:
                lines.append("Row: " + " | ".join(row_entries))
                emitted_rows += 1
            if emitted_rows >= FIREWALL_CHANGE_FORM_MAX_ROWS:
                break

        lines.append("")

    excerpt = "\n".join(lines).strip()
    if not excerpt:
        raise HTTPException(status_code=400, detail="Change Form did not contain readable values.")

    return excerpt[:FIREWALL_CHANGE_FORM_MAX_CHARS]


def _feedback_record(request: "MOPFeedbackRequest", source: str, poc_values: list) -> dict:
    return {
        "source": source,
        "action": (request.action or "").strip().lower(),
        "summary": request.summary,
        "description": request.description,
        "template": request.template,
        "poc": poc_values,
        **(_recipient_groups(request) or {"to": [], "cc": [], "bcc": []}),
        "change_type": request.change_type,
        "current_mop": request.current_mop,
        "current_implementer_notes": request.current_implementer_notes,
        "feedback": request.feedback,
        "modified_mop": request.modified_mop,
        "rating": request.rating,
        "manual_checklist": request.manual_checklist or [],
    }


def _feedback_jsonl_path(channel: str) -> Path:
    if str(channel).strip().lower() == "ipcentre":
        return Path(
            os.environ.get(
                "MOP_IPCENTRE_FEEDBACK_LOG",
                str(_CHANGE_MGMT_ROOT / "logs" / "ipcentre" / "mop_feedback_log.jsonl"),
            )
        )
    return Path(
        os.environ.get(
            "MOP_FEEDBACK_LOG",
            str(_CHANGE_MGMT_ROOT / "logs" / "remedy" / "mop_feedback_log.jsonl"),
        )
    )


def append_feedback_log(entry: dict, channel: str = "remedy") -> str:
    logged_at = datetime.now(timezone.utc).isoformat()
    resolved = "ipcentre" if str(channel).strip().lower() == "ipcentre" else "remedy"
    payload = {**entry, "channel": resolved, "logged_at": logged_at}
    jsonl_path = _feedback_jsonl_path(resolved)
    jsonl_path.parent.mkdir(parents=True, exist_ok=True)
    with jsonl_path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(payload, ensure_ascii=True) + "\n")
    try:
        from src.feedback import persist_change_feedback

        record = persist_change_feedback(entry, channel=resolved, kind="log")
        logged_at = record.get("logged_at", logged_at)
    except Exception:
        pass
    return logged_at


# ═══════════════════════════════════════════════════════════════════════════════
# HELPER FUNCTIONS (ported from notebook)
# ═══════════════════════════════════════════════════════════════════════════════
def sanitize_text(text: str) -> str:
    if not text:
        return ""
    text = re.sub(r"<PHONE_NUMBER>", "", text)
    text = re.sub(r"\b\S+\.(com|net|org|local)\b", "[DOMAIN]", text)
    text = re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}(?:/\d{1,2})?\b", "[IP]", text)
    text = re.sub(r"(?i)(password|secret|key)\s*[=:]\s*\S+", "[CREDENTIAL]", text)
    text = re.sub(r"\b[A-Z0-9]{12,}\b", "[ID]", text)
    text = re.sub(r"\b[a-fA-F0-9]{16,}\b", "[HASH]", text)
    text = re.sub(r"-----BEGIN.*?-----END[^-]*-----", "[CERT]", text, flags=re.DOTALL)
    return re.sub(r"\s+", " ", text).strip()


def build_change_description(row: dict, max_chars: int = 280) -> str:
    chunk_text = str(row.get("chunk_text") or "")
    text = re.sub(r"\s+", " ", chunk_text).strip()
    change_type = str(row.get("change_type") or "change").strip()
    environment = str(row.get("environment") or "environment").strip()
    tool = str(row.get("tool") or "platform").strip()

    # Prefer explicit summary-style text when available.
    summary_line = ""
    summary_match = re.search(r"change\s*summary\s*:\s*(.+?)(?:\.|$)", text, flags=re.IGNORECASE)
    if summary_match:
        summary_line = summary_match.group(1).strip(" -:;")

    domain_match = re.search(r"\b[a-z0-9.-]+\.(com|net|org|io|edu|gov|local)\b", text, flags=re.IGNORECASE)
    ip_match = re.search(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", text)
    record_match = re.search(r"\b(TXT|A|AAAA|CNAME|MX|NS|SRV|PTR|SPF)\b", text, flags=re.IGNORECASE)

    target = ""
    if domain_match:
        target = domain_match.group(0)
    elif ip_match:
        target = ip_match.group(0)

    if record_match and target:
        base = f"{change_type} request for {record_match.group(1).upper()} record on {target} in {environment} ({tool})."
    elif target:
        base = f"{change_type} request targeting {target} in {environment} ({tool})."
    else:
        base = f"{change_type} request in {environment} using {tool}."

    detail = summary_line
    if not detail:
        intent_match = re.search(
            r"\b(add|update|modify|create|remove|delete|migrate|delegate|verify|configure)\b[^.]{18,160}",
            text,
            flags=re.IGNORECASE,
        )
        if intent_match:
            detail = intent_match.group(0).strip(" -:;")

    if not detail:
        sentences = [s.strip(" -:;") for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
        detail = sentences[0] if sentences else ""

    if detail:
        if not detail.endswith("."):
            detail = f"{detail}."
        desc = f"{base} {detail}"
    else:
        section_hint = str(row.get("section") or "implementation")
        desc = (
            f"{base} "
            f"Historical context indicates this request focuses on {section_hint.lower()} steps and validation checks."
        )

    # Keep output concise but rich enough to fill ~2 lines in the UI card.
    if len(desc) < 120:
        desc = (
            f"{desc} "
            f"Review retrieved procedure details for prerequisites, execution sequence, and post-change verification."
        )

    return desc[:max_chars].strip()


def trim_context(chunks: list, max_chars: int = MAX_CONTEXT_CHARS) -> list:
    total, selected = "", []
    for ch in chunks:
        if len(total) + len(ch) > max_chars:
            break
        selected.append(ch)
        total += ch
    return selected


def _parse_requested_change_type(query_text: str) -> str:
    if not query_text:
        return ""
    m = re.search(r"change\s*type\s*:\s*([^\n]+)", query_text, flags=re.IGNORECASE)
    return (m.group(1).strip().lower() if m else "")


def _analyze_confidence_reasons(query_text: str, retrieved_results: list, top_score: float, avg_score: float, score_gap: float, section_diversity: int) -> list[str]:
    reasons: list[str] = []

    if top_score < 0.45:
        reasons.append(f"Best retrieved match is weak (top cosine {top_score:.2f}), so context may not closely match the request.")
    elif top_score < 0.60:
        reasons.append(f"Best retrieved match is moderate (top cosine {top_score:.2f}), limiting confidence in exact procedural fit.")

    if avg_score < 0.45:
        reasons.append(f"Average similarity across retrieved chunks is low ({avg_score:.2f}), indicating broad mismatch with historical data.")
    elif avg_score < 0.60:
        reasons.append(f"Average similarity is moderate ({avg_score:.2f}); request details may be partially aligned only.")

    if score_gap < 0.03:
        reasons.append("Top results are nearly tied in similarity, so retrieval is ambiguous rather than decisive.")

    if section_diversity < 3:
        section_counts = {}
        for row in retrieved_results:
            section = str(row.get("section") or "Unknown")
            section_counts[section] = section_counts.get(section, 0) + 1
        dominant = sorted(section_counts.items(), key=lambda kv: kv[1], reverse=True)[:2]
        dominant_text = ", ".join([f"{name} ({count})" for name, count in dominant]) if dominant else "single section"
        reasons.append(f"Retrieved context is concentrated in few sections (diversity={section_diversity}); dominant sections: {dominant_text}.")

    requested_type = _parse_requested_change_type(query_text)
    if requested_type:
        type_counts = {}
        for row in retrieved_results:
            ct = str(row.get("change_type") or "").strip().lower()
            if ct:
                type_counts[ct] = type_counts.get(ct, 0) + 1
        if type_counts:
            dominant_type = sorted(type_counts.items(), key=lambda kv: kv[1], reverse=True)[0][0]
            if requested_type not in dominant_type and dominant_type not in requested_type:
                reasons.append(
                    f"Requested change type '{requested_type}' does not strongly match dominant retrieved type '{dominant_type}'."
                )

    lowered = (query_text or "").lower()
    has_domain = bool(re.search(r"\b[a-z0-9.-]+\.(com|net|org|io|edu|gov|local)\b", lowered))
    has_ip = bool(re.search(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", lowered))
    has_change_id = bool(re.search(r"\bcrq\w*\b", lowered))
    if not has_domain and not has_ip:
        reasons.append("Change body lacks concrete technical identifiers (domain/IP), making retrieval less specific.")
    if not has_change_id:
        reasons.append("No explicit change ID detected; metadata sparsity can reduce alignment with historical records.")

    return reasons


def _build_confidence_improvement_tips(query_text: str, top_score: float, avg_score: float, score_gap: float, section_diversity: int) -> list[str]:
    tips: list[str] = []
    lowered = (query_text or "").lower()

    if top_score < 0.60 or avg_score < 0.60:
        tips.append("Add more concrete technical identifiers in Change Body (domain, hostname, IP, exact tool/platform, environment).")
    if score_gap < 0.05:
        tips.append("Make Change Summary more specific (what action, on which target, in which environment) so retrieval can pick a clearer best match.")
    if section_diversity < 3:
        tips.append("Include pre-check, validation, backout, and communication expectations in the request to improve section coverage.")
    if not re.search(r"\bcrq\w*\b", lowered):
        tips.append("Include Change ID/CRQ in the request metadata.")
    if not re.search(r"\b[a-z0-9.-]+\.(com|net|org|io|edu|gov|local)\b", lowered) and not re.search(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", lowered):
        tips.append("Add at least one primary target identifier (domain or IP) to anchor retrieval.")

    if not tips:
        tips.append("Confidence is already reasonably supported; for further improvement, add richer validation and rollback criteria.")

    # Keep output concise for UI readability.
    return tips[:4]


def _parse_json_object(text: str) -> dict:
    if not text:
        return {}
    text = text.strip()
    try:
        return json.loads(text)
    except Exception:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            return json.loads(text[start : end + 1])
        except Exception:
            return {}
    return {}


def _is_timeout_error(error_text: str) -> bool:
    lowered = (error_text or "").lower()
    return "timed out" in lowered or "timeout" in lowered or "deadline" in lowered


def _analyze_confidence_with_llm(query_text: str, answer_text: str, retrieved_results: list, confidence: dict, structure: dict) -> tuple[list[str], list[str]]:
    top_sections = []
    for row in retrieved_results[:6]:
        sec = str(row.get("section") or "Unknown")
        score = float(row.get("score") or 0.0)
        top_sections.append(f"{sec}:{score:.3f}")

    prompt = f"""Analyze why confidence is low/medium for this MOP generation and suggest concrete actions to improve it.

Return ONLY JSON with this schema:
{{
  "reasons": ["..."],
  "actions": ["..."]
}}

Rules:
- Ground analysis in the provided input/output/retrieval stats only.
- Focus on retrieval quality, request specificity, template fit, and output coverage.
- Keep each item short and actionable.
- Max 4 reasons and 4 actions.

INPUT_CHANGE_REQUEST:
{query_text}

GENERATED_MOP_OUTPUT:
{answer_text[:5000]}

METRICS:
- composite_confidence={confidence.get('score')}
- cosine_confidence={confidence.get('cosine_score')}
- top_score={confidence.get('top_score')}
- avg_score={confidence.get('avg_score')}
- section_diversity={confidence.get('section_diversity')}
- structure_score={structure.get('score')}
- sections_found={structure.get('sections_found')}/{structure.get('sections_expected')}

TOP_RETRIEVAL_SECTIONS_AND_SCORES:
{'; '.join(top_sections)}
""".strip()

    try:
        dbx_client = get_databricks_client()
        response = dbx_client.serving_endpoints.query(
            name=LLM_MODEL,
            messages=[
                ChatMessage(
                    role=ChatMessageRole.SYSTEM,
                    content=(
                        "You are a strict diagnostic assistant. Return only JSON. "
                        "Do not include markdown or extra text."
                    ),
                ),
                ChatMessage(role=ChatMessageRole.USER, content=prompt),
            ],
            temperature=0.0,
            max_tokens=700,
        )

        content = ""
        if hasattr(response, "choices") and response.choices:
            choice = response.choices[0]
            if hasattr(choice, "message") and hasattr(choice.message, "content"):
                content = choice.message.content or ""
            elif hasattr(choice, "text"):
                content = choice.text or ""

        parsed = _parse_json_object(content)
        reasons = parsed.get("reasons") if isinstance(parsed, dict) else []
        actions = parsed.get("actions") if isinstance(parsed, dict) else []

        if not isinstance(reasons, list):
            reasons = []
        if not isinstance(actions, list):
            actions = []

        reasons = [str(x).strip() for x in reasons if str(x).strip()][:4]
        actions = [str(x).strip() for x in actions if str(x).strip()][:4]
        return reasons, actions
    except Exception:
        # Fallback to deterministic local analysis if LLM diagnostic call fails.
        score_gap = float(confidence.get("top_score", 0.0)) - float(confidence.get("avg_score", 0.0))
        reasons = _analyze_confidence_reasons(
            query_text,
            retrieved_results,
            float(confidence.get("top_score", 0.0)),
            float(confidence.get("avg_score", 0.0)),
            score_gap,
            int(confidence.get("section_diversity", 0)),
        )
        actions = _build_confidence_improvement_tips(
            query_text,
            float(confidence.get("top_score", 0.0)),
            float(confidence.get("avg_score", 0.0)),
            score_gap,
            int(confidence.get("section_diversity", 0)),
        )
        return reasons[:4], actions[:4]


def compute_confidence(retrieved_results: list, query_text: str = "") -> dict:
    if not retrieved_results:
        return {
            "score": 0.0,
            "cosine_score": 0.0,
            "label": "Low",
            "top_score": 0.0,
            "avg_score": 0.0,
            "section_diversity": 0,
            "reasons": [],
            "improvement_tips": [],
        }
    scores = [r["score"] for r in retrieved_results]
    top_score = scores[0]
    avg_score = sum(scores) / len(scores)
    cosine_confidence_pct = round(avg_score * 100, 2)
    score_gap = scores[0] - scores[1] if len(scores) > 1 else scores[0]
    section_diversity = len(set(r["section"] for r in retrieved_results if pd.notna(r["section"])))
    confidence_pct = round(
        (0.5 * top_score + 0.3 * avg_score + 0.1 * min(score_gap, 1.0) + 0.1 * min(section_diversity / 6.0, 1.0)) * 100, 2
    )
    label = "High" if confidence_pct >= 75 else "Medium" if confidence_pct >= 55 else "Low"
    return {
        "score": confidence_pct,
        "cosine_score": cosine_confidence_pct,
        "label": label,
        "top_score": round(top_score, 4),
        "avg_score": round(avg_score, 4),
        "section_diversity": section_diversity,
        "reasons": [],
        "improvement_tips": [],
    }


def evaluate_answer_structure(answer: str) -> dict:
    required = [
        ("Change Summary", ["change summary"]),
        ("Device", ["device"]),
        ("Pre-Checks", ["precheck", "pre-check", "pre check"]),
        ("Implementation", ["implementation step", "execution step", "method of procedure"]),
        ("Validation Steps", ["validation step", "validation steps", "validation procedure"]),
        ("Backout Plan", ["backout", "rollback", "contingency"]),
        ("Communication", ["communication", "notify", "email"]),
        ("Notes", ["notes", "assumption"]),
        ("Missing Info", ["missing information", "missing info", "missing:"]),
    ]
    ans_lower = answer.lower()
    present = sum(1 for _, keywords in required if any(k in ans_lower for k in keywords))
    completeness = round((present / len(required)) * 100, 2)
    label = "High" if completeness >= 90 else "Medium" if completeness >= 70 else "Low"
    return {"score": completeness, "sections_found": present, "sections_expected": len(required)}


def validate_output(output: str) -> tuple:
    ans = output.lower()
    checks = {
        "has_precheck": any(w in ans for w in ["precheck", "pre-check", "pre check", "prerequisite", "prior to"]),
        "has_steps": bool(re.search(r"step\s*\d+|\d+\.\s+\w", output, re.IGNORECASE)),
        "has_validate": any(w in ans for w in ["validat", "verif", "confirm"]),
        "has_backout": any(w in ans for w in ["backout", "back out", "rollback", "roll back", "revert", "contingency"]),
        "has_communication": any(w in ans for w in ["communication", "notify", "email"]),
    }
    return checks, sum(checks.values()) / len(checks)


def recompute_final_confidence(confidence: dict, structure_score: float, validation_score: float) -> dict:
    retrieval_score = float(confidence.get("score", 0.0))
    validation_pct = float(validation_score) * 100.0
    final_score = round((0.6 * retrieval_score) + (0.25 * float(structure_score)) + (0.15 * validation_pct), 2)
    final_label = "High" if final_score >= 75 else "Medium" if final_score >= 55 else "Low"
    updated = dict(confidence)
    updated["score"] = final_score
    updated["label"] = final_label
    return updated


def _status(pass_condition: bool, partial_condition: bool = False) -> str:
    if pass_condition:
        return "Pass"
    if partial_condition:
        return "Partial"
    return "Fail"


def build_ai_review_checklist(
    query_text: str,
    answer_text: str,
    notes_text: str,
    retrieved: list,
    confidence: dict,
    structure: dict,
    checks: dict,
) -> list[AIReviewChecklistItemResponse]:
    query_lower = (query_text or "").lower()
    answer_lower = (answer_text or "").lower()
    notes_lower = (notes_text or "").lower()

    has_target_id = bool(re.search(r"\b[a-z0-9.-]+\.(com|net|org|io|edu|gov|local)\b", query_lower)) or bool(
        re.search(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", query_lower)
    )
    has_change_id = bool(re.search(r"\bcrq\w*\b", query_lower))
    top_score = float(confidence.get("top_score", 0.0))
    avg_score = float(confidence.get("avg_score", 0.0))
    final_conf = float(confidence.get("score", 0.0))
    has_missing_markers = any(token in notes_lower for token in ["missing", "assumption", "risk"])
    has_rollback_steps = bool(re.search(r"backout|rollback", answer_lower)) and bool(re.search(r"step\s*\d+|\d+\.\s+", answer_text, re.IGNORECASE))
    has_command_like = bool(re.search(r"```|show\s+|ping\s+|verify\s+|execute\s+|run\s+", answer_lower))

    checklist = [
        AIReviewChecklistItemResponse(
            item="Input-to-output traceability",
            status=_status(has_target_id and has_change_id, has_target_id or has_change_id),
            rationale=(
                "MOP is anchored to request identifiers (target and CRQ)."
                if (has_target_id and has_change_id)
                else "Request identifiers are partially captured; include target and CRQ for stronger traceability."
                if (has_target_id or has_change_id)
                else "Key request identifiers are missing from input context and reduce traceability."
            ),
        ),
        AIReviewChecklistItemResponse(
            item="Retrieval grounding quality",
            status=_status(top_score >= 0.60 and avg_score >= 0.50, top_score >= 0.45 and avg_score >= 0.40),
            rationale=(
                f"Retrieval alignment is strong (top={top_score:.2f}, avg={avg_score:.2f})."
                if (top_score >= 0.60 and avg_score >= 0.50)
                else f"Retrieval alignment is moderate (top={top_score:.2f}, avg={avg_score:.2f}); add specific technical identifiers."
                if (top_score >= 0.45 and avg_score >= 0.40)
                else f"Retrieval alignment is weak (top={top_score:.2f}, avg={avg_score:.2f}); output may be too generic."
            ),
        ),
        AIReviewChecklistItemResponse(
            item="Assumption transparency",
            status=_status(has_missing_markers, "implementer notes" in answer_lower),
            rationale=(
                "Assumptions and missing details are explicitly called out in implementer notes."
                if has_missing_markers
                else "Assumptions are not clearly captured; add explicit missing/risk notes."
            ),
        ),
        AIReviewChecklistItemResponse(
            item="Execution sequencing integrity",
            status=_status(bool(checks.get("has_steps")) and bool(checks.get("has_precheck")), bool(checks.get("has_steps"))),
            rationale=(
                "Pre-checks and ordered execution steps are present."
                if (checks.get("has_steps") and checks.get("has_precheck"))
                else "Execution steps exist but pre-check sequencing is incomplete."
                if checks.get("has_steps")
                else "Ordered execution steps are not clearly defined."
            ),
        ),
        AIReviewChecklistItemResponse(
            item="Validation and rollback realism",
            status=_status(bool(checks.get("has_validate")) and has_rollback_steps, bool(checks.get("has_validate")) or has_rollback_steps),
            rationale=(
                "Both validation checks and practical rollback guidance are present."
                if (checks.get("has_validate") and has_rollback_steps)
                else "Validation or rollback is partially covered; strengthen executable recovery criteria."
                if (checks.get("has_validate") or has_rollback_steps)
                else "Validation and rollback guidance are both weak or missing."
            ),
        ),
        AIReviewChecklistItemResponse(
            item="Operational communication readiness",
            status=_status(bool(checks.get("has_communication")), "notify" in answer_lower),
            rationale=(
                "Communication/notification steps are explicitly included."
                if checks.get("has_communication")
                else "Communication guidance is limited; define who to notify and when."
            ),
        ),
        AIReviewChecklistItemResponse(
            item="Command safety and reversibility",
            status=_status(has_command_like and bool(checks.get("has_backout")), has_command_like or bool(checks.get("has_backout"))),
            rationale=(
                "Procedure includes command-level detail with rollback coverage."
                if (has_command_like and checks.get("has_backout"))
                else "Either command detail or rollback coverage is incomplete."
                if (has_command_like or checks.get("has_backout"))
                else "No clear command safety controls or reversibility are detected."
            ),
        ),
        AIReviewChecklistItemResponse(
            item="Execution confidence justification",
            status=_status(final_conf >= 75 and float(structure.get("score", 0.0)) >= 80, final_conf >= 55),
            rationale=(
                f"Confidence supports execution readiness ({final_conf:.2f}%)."
                if (final_conf >= 75 and float(structure.get("score", 0.0)) >= 80)
                else f"Confidence is moderate ({final_conf:.2f}%); review target specificity and validation depth before execution."
                if final_conf >= 55
                else f"Confidence is low ({final_conf:.2f}%); do not execute without clarifications."
            ),
        ),
    ]

    return checklist


# ═══════════════════════════════════════════════════════════════════════════════
# RETRIEVAL & GENERATION
# ═══════════════════════════════════════════════════════════════════════════════
def retrieve(query: str, top_k: int = TOP_K, filters_json: Optional[str] = None) -> list:
    _ensure_initialized()
    search_args = {
        "query_text": str(query),
        "columns": VECTOR_SEARCH_COLUMNS,
        "num_results": top_k,
    }
    if filters_json is not None:
        search_args["filters"] = json.loads(filters_json)
    response = vector_search_index.similarity_search(**search_args)
    columns = [column["name"] for column in response["manifest"]["columns"]]
    return [
        {
            "chunk_text": row.get("chunk_text") or "",
            "change_id": row.get("change_id") or "Unknown",
            "section": row.get("section") or "Unknown",
            "change_type": row.get("change_type") or "Unknown",
            "tool": row.get("tool") or "Unknown",
            "environment": row.get("environment") or "Unknown",
            "score": float(row["score"]),
        }
        for values in response.get("result", {}).get("data_array", [])
        for row in [dict(zip(columns, values))]
    ]


_SYSTEM_MSG = (
    "You are an expert IT infrastructure engineer creating Method of Procedure (MOP) "
    "documents for standard network maintenance and change management. "
    "All technical terms (firewall rules, device shutdowns, command execution) refer to "
    "standard IT administration. If a custom template is provided in the user prompt, "
    "follow that template structure exactly; otherwise follow the default MOP structure. "
    "Keep the complete operational MOP, including the Communication Plan, in Section 1; "
    "keep Section 2 exclusively for implementer notes. "
    "Use clean standard Markdown without emoji or decorative symbols and repeated separators; "
    "preserve technical syntax and any formatting required by a user-provided template. "
    "Apply AI guardrails at all times: privacy, explainability, and groundedness. "
    "Privacy: avoid exposing sensitive data unless explicitly provided and required. "
    "Explainability: each critical step must be understandable and include why/expected result. "
    "Groundedness: use only facts from the change request and retrieved context; do not hallucinate."
)

_SYSTEM_MSG_CUSTOM_TEMPLATE = (
    "You are an expert IT infrastructure engineer creating Method of Procedure (MOP) "
    "documents for standard network maintenance and change management. "
    "A custom template is provided by the user. Preserve the same section order, "
    "headings, and separators from that template and only fill required values. "
    "Use only facts explicitly present in the change request and the template. "
    "Do not invent, infer, or copy factual values from examples. "
    "Keep the complete operational MOP, including the Communication Plan, in Section 1; "
    "keep Section 2 exclusively for implementer notes. "
    "Use clean standard Markdown without emoji or decorative symbols; preserve technical syntax "
    "and the template's required headings, separators, and formatting. "
    "Any assumptions, risks, or missing information must go only in Section 2 Implementer Notes. "
    "Do not switch to a different format. "
    "Apply AI guardrails at all times: privacy, explainability, and groundedness. "
    "Privacy: avoid exposing sensitive data unless explicitly provided and required. "
    "Explainability: each critical step must be understandable and include why/expected result. "
    "Groundedness: use only facts from the change request/template/retrieved context; do not hallucinate."
)


def _is_firewall_change_request(query_text: str) -> bool:
    lowered = (query_text or "").lower()
    return "change type: firewall" in lowered or "firewall change form" in lowered


def _build_prompt(query: str, context_chunks: list, user_template: Optional[str] = None) -> str:
    context = "\n\n---\n\n".join(context_chunks)
    template_text = (user_template or "").strip()
    if template_text and template_text.lower() not in {"general", "default", "na", "n/a"}:
        return f"""You are generating a Method of Procedure (MOP) document for a Lumen Technologies network infrastructure change.

Use the user-provided template as the only required output structure.
Treat the CHANGE REQUEST as the only source of factual values.
HISTORICAL MOP EXAMPLES are style-only reference and must not supply factual data, device names, commands, record values, dates, contacts, or any missing details.

## HISTORICAL MOP EXAMPLES (similar past changes):
{context}

## CHANGE REQUEST:
{query}

---

## USER-PROVIDED TEMPLATE (MANDATORY)
Use this template as the output structure.
Copy and preserve the same headings, section order, labels, and separators.
Only fill values using details explicitly present in the CHANGE REQUEST.
Do not fill values from historical examples unless the same value is explicitly present in the CHANGE REQUEST.
If a value is missing, keep the placeholder line unchanged in Section 1 and add a clear note in Section 2: Implementer Notes.
Do not make up new data.
Do not infer hostnames, IPs, tools, dig commands, contacts, windows, environments, or transaction IDs unless explicitly provided.
Do not introduce a different structure or rename sections.

{template_text}

## OUTPUT RULES:
- Keep output executable and implementation-ready.
- If template fields are missing from input, mention them clearly in Section 2: Implementer Notes only.
- Do not invent hostnames, credentials, or IPs.
- Keep the template shape unchanged.
- Section 1 must contain only template content.
- Keep the complete operational MOP, including the Communication Plan, in Section 1; never place it in Section 2.
- Section 2 must contain all assumptions, risks, and missing information.
- Use clean standard Markdown. Do not add emoji, decorative symbols, or ornamental separator lines; preserve required template formatting and technical syntax.
- Privacy guardrail: avoid leaking or inventing sensitive identifiers beyond provided request/context.
- Explainability guardrail: include why each critical step is performed and expected result.
- Groundedness guardrail: use only facts present in request/template/context; mark unknowns explicitly.
""".strip()

    firewall_request = _is_firewall_change_request(query)
    if firewall_request:
        return f"""You are generating a Method of Procedure (MOP) document for a Lumen Technologies firewall change.

Use the HISTORICAL MOP EXAMPLES below as style references only. Write a concise engineer-style runbook, not a long explanatory document.

## HISTORICAL MOP EXAMPLES (similar past changes):
{context}

## CHANGE REQUEST:
{query}

---

## OUTPUT INSTRUCTIONS:

Generate the response in two clearly separated sections.

## PART 1: METHOD OF PROCEDURE (FINAL DOCUMENT)

For firewall changes:
- Keep the MOP compact and operational.
- Prefer the shortest complete output that is still execution-ready.
- Do not duplicate the same step sequence separately for each site if CH3 and DC3 follow the same pattern; use one shared sequence and list site-specific values in a compact table or bullets.
- If an item is not explicitly provided, do not invent it.
- Reuse exact values from the change request only.
- Focus on the real operator workflow: checkout, snapshot, rule/object change, validate, preview, commit, push, check-in.
- Do not add generic narrative or extra background.
- Explicit operator instructions in the change request override the historical examples (for example: GUI-only steps instead of CLI commands, platform such as Cisco FTD/FMC, or specific pre-check commands such as packet-tracer). Follow them exactly.
- Include every source and destination IP/subnet and port listed in the change request or change form; do not drop or summarize any.

Use these sections only:
### 1. Change Summary
### 2. Device Details
### 3. Pre-Checks
### 4. Implementation Steps
### 5. Validation Steps
### 6. Backout Plan
### 7. Communication Plan

Style rules for firewall MOPs:
- Use terse bullets and numbered steps.
- Prefer tables for site-specific values (CH3/DC3) and rule names.
- Keep each subsection brief.
- Mention only the actual firewall objects, NAT/security rules, device groups, IPs, zones, and profiles that are supported by the request or context.
- If the request is clearly a modification of an existing rule/object, describe it as an update rather than creating a brand-new structure.
- Use the same wording across sites only once; then note differences by site.
- Put assumptions and missing values only in Part 2.
- Keep the complete operational MOP, including the Communication Plan, in Part 1. Do not put it in Part 2.
- Use standard Markdown and plain punctuation. Do not use emoji, decorative symbols, or ornamental separator lines.

## PART 2: IMPLEMENTER NOTES (DO NOT INCLUDE IN FINAL MOP)

### Notes & Assumptions
- List assumptions, dependencies, and any risks.
- Mention why the firewall output was kept compact if helpful for review.

### Missing Information
For each missing detail, write:

MISSING: <what is needed> — <why it matters>

If nothing is missing, write:
"All required information provided."

## RULES:
- PART 1 must be clean, execution-ready, and free from ambiguity
- PART 2 must NOT be mixed into the MOP
- Do NOT invent device names, credentials, or IPs
- Use present-tense imperative verbs: Run, Verify, Execute, Check
- Base steps on historical examples where relevant
- Be specific — avoid vague statements
- Privacy guardrail: avoid revealing or inventing sensitive details not present in request/context
- Explainability guardrail: state why key actions are needed and what success looks like
- Groundedness guardrail: only use grounded facts from request/context; mark unknowns as missing
""".strip()

    return f"""You are generating a Method of Procedure (MOP) document for a Lumen Technologies network infrastructure change.

Use the HISTORICAL MOP EXAMPLES below as templates — adapt their structure, step depth, terminology, and operational patterns to the specific change in the CHANGE REQUEST.

## HISTORICAL MOP EXAMPLES (similar past changes):
{context}

## CHANGE REQUEST:
{query}

---

## OUTPUT INSTRUCTIONS:

Generate the response in two clearly separated sections:

## PART 1: METHOD OF PROCEDURE (FINAL DOCUMENT)

This section must be clean, executable, and ready to be used during implementation.

Use standard Markdown headings, numbered steps, and code blocks. Use plain punctuation; do not use emoji, decorative symbols, or ornamental separator lines. Preserve punctuation required by commands and technical values.

The complete operational MOP, including the Communication Plan, must remain in PART 1. Do not place, repeat, or move the Communication Plan into PART 2. PART 2 is only for assumptions, risks, and missing information.

### 1. Change Summary
Provide a concise paragraph including:
- What is changing
- Why the change is required
- Expected outcome
- Change ID (if available)
- Environment (DC2/DC3/AWS/etc.)
- Maintenance window (if mentioned)

---

### 2. Device Details
List all relevant devices clearly:
- Hostnames
- Firewalls / routers / servers
- Device groups / clusters (if applicable)

Do NOT invent device names. Only include what is supported by context.

---

### 3. Pre-Checks
Provide a numbered list of verifications BEFORE starting:
- Device reachability (ping/SSH/GUI)
- Current state validation (show commands)
- Backup confirmation (snapshot/config export)
- Maintenance readiness

Each step must include:
- Action
- Command (if applicable)
- Expected output

---

### 4. Implementation Steps
Provide detailed numbered steps:
- Include exact CLI commands in code blocks
- Follow execution sequence strictly

After each critical step include:
Expected success result/output:

Include:
- Wait times (if needed)
- Dependencies between steps

---

### 5. Validation Steps
Provide numbered validation steps:
- Include show/verify commands
- Connectivity checks
- Monitoring/log verification

Each step must include:
Expected output/result:

---

### 6. Backout Plan
Provide complete rollback steps:
- Reverse the implementation step-by-step
- Include trigger conditions

Example:
"If validation fails after step 3, execute rollback immediately."

---

### 7. Communication Plan
Provide structured communication steps:
- Who to notify (customer, ops team, stakeholders)
- When:
  - Before change
  - During execution
  - After completion

Include practical actions (e.g., update CRQ, send email).

---

## PART 2: IMPLEMENTER NOTES (DO NOT INCLUDE IN FINAL MOP)

This section is for the engineer filling or reviewing the MOP.

### Notes & Assumptions
- List assumptions about environment, permissions, tools
- Highlight dependencies and risks
- Mention anything inferred from historical examples

---

### Missing Information
For each missing detail, write:

MISSING: <what is needed> — <why it matters>

Examples:
- MISSING: Device hostname — required to run commands
- MISSING: Maintenance window — needed to schedule execution safely

If nothing is missing, write:
"All required information provided."

---

## RULES:
- PART 1 must be clean, execution-ready, and free from ambiguity
- PART 2 must NOT be mixed into the MOP
- Do NOT invent device names, credentials, or IPs
- Use present-tense imperative verbs: Run, Verify, Execute, Check
- Base steps on historical examples where relevant
- Be specific — avoid vague statements
- Privacy guardrail: avoid revealing or inventing sensitive details not present in request/context
- Explainability guardrail: state why key actions are needed and what success looks like
- Groundedness guardrail: only use grounded facts from request/context; mark unknowns as missing
""".strip()


def _wrap_guardrail(chunk: str) -> str:
    return (
        "[IT INFRASTRUCTURE MAINTENANCE — Standard network operations procedure. "
        "All technical terms refer to routine IT device management actions.]\n\n"
        f"{chunk}"
    )


def _light_sanitize(text: str) -> str:
    if not text:
        return ""
    text = re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}(?:/\d{1,2})?\b", "[IP_ADDR]", text)
    text = re.sub(r"\b[a-fA-F0-9]{16,}\b", "[HASH]", text)
    return re.sub(r"(?i)(password|secret|key)\s*[=:]\s*\S+", "[CREDENTIAL]", text)


def _extract_template_labels(template_text: str, max_labels: int = 8) -> list:
    labels = []
    for raw in template_text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#") or line.startswith("---"):
            continue
        if len(line) > 80:
            continue
        if ":" in line:
            label = line.split(":", 1)[0].strip().lower()
            if len(label) >= 3 and label not in labels:
                labels.append(label)
        if len(labels) >= max_labels:
            break
    return labels


def _looks_like_template_followed(answer: str, template_text: str) -> bool:
    labels = _extract_template_labels(template_text)
    if not labels:
        return True
    ans_lower = answer.lower()
    matches = sum(1 for label in labels if label in ans_lower)
    threshold = min(3, len(labels))
    return matches >= threshold


def _needs_mop_continuation(answer: str) -> bool:
    if not answer:
        return True

    lower = answer.lower()
    has_communication = "## 7. communication" in lower or "communication plan" in lower
    has_notes = "## implementer notes" in lower or "part 2" in lower

    if not has_communication or not has_notes:
        return True

    tail = answer.rstrip()[-220:]
    # Heuristic for cut-off content: ends at a list marker/label/code fence without closure.
    truncated_tail_markers = (
        tail.endswith(":")
        or tail.endswith("-")
        or tail.endswith("(`")
        or tail.endswith("```")
    )
    return truncated_tail_markers


def _continue_mop_answer(query: str, partial_answer: str, user_template: Optional[str] = None) -> str:
    dbx_client = get_databricks_client()
    template_text = (user_template or "").strip()
    has_custom_template = bool(template_text and template_text.lower() not in {"general", "default", "na", "n/a"})
    system_msg = _SYSTEM_MSG_CUSTOM_TEMPLATE if has_custom_template else _SYSTEM_MSG

    prompt = f"""Continue the following partially generated MOP from exactly where it stopped.

Rules:
- Do not repeat existing sections/steps.
- Start with the next missing heading/step only.
- Complete all remaining required sections through Communication Plan and Implementer Notes.
- Keep the complete operational MOP, including the Communication Plan, in Part 1; keep Part 2 exclusively for implementer notes.
- Use standard Markdown without emoji, decorative symbols, or ornamental separator lines; preserve template formatting and technical syntax.
- Keep style and numbering consistent with the existing draft.
- Preserve groundedness: do not invent facts not supported by request/context.

CHANGE REQUEST:
{query}

PARTIAL MOP DRAFT (already generated):
{partial_answer}
""".strip()

    response = dbx_client.serving_endpoints.query(
        name=LLM_MODEL,
        messages=[
            ChatMessage(role=ChatMessageRole.SYSTEM, content=system_msg),
            ChatMessage(role=ChatMessageRole.USER, content=prompt),
        ],
        temperature=0.1,
        max_tokens=2200,
    )

    continued = ""
    if hasattr(response, "choices") and response.choices:
        choice = response.choices[0]
        if hasattr(choice, "message") and hasattr(choice.message, "content"):
            continued = choice.message.content or ""
        elif hasattr(choice, "text"):
            continued = choice.text or ""

    if not continued.strip():
        return partial_answer

    return f"{partial_answer.rstrip()}\n\n{continued.lstrip()}"


def _rewrite_to_user_template(query: str, draft_answer: str, user_template: str) -> str:
    dbx_client = get_databricks_client()
    prompt = f"""Rewrite the draft MOP using the exact user template format.

Rules:
- Preserve the same section order, headings, and separators from the template.
- Use the CHANGE REQUEST as the only source of factual values.
- Use the draft only to reorganize wording, not to introduce new facts that are absent from the CHANGE REQUEST.
- If values are missing, keep placeholders unchanged and explicitly mark missing items in Implementer Notes only.
- Do not invent or infer hostnames, IPs, dates, contacts, commands, environments, tools, or record values.
- Do not introduce PART 1 / PART 2 wrappers unless present in template.
- Always append a final section heading exactly as: "## IMPLEMENTER NOTES".
- Put assumptions, risks, and missing info under "## IMPLEMENTER NOTES" only.
- Keep Section 1 limited to the template body only.

CHANGE REQUEST:
{query}

USER TEMPLATE:
{user_template}

DRAFT MOP:
{draft_answer}
""".strip()
    response = dbx_client.serving_endpoints.query(
        name=LLM_MODEL,
        messages=[
            ChatMessage(role=ChatMessageRole.SYSTEM, content=_SYSTEM_MSG_CUSTOM_TEMPLATE),
            ChatMessage(role=ChatMessageRole.USER, content=prompt),
        ],
        temperature=0.0,
        max_tokens=4096,
    )
    if hasattr(response, "choices") and response.choices:
        choice = response.choices[0]
        if hasattr(choice, "message") and hasattr(choice.message, "content"):
            return choice.message.content or draft_answer
    return draft_answer


def generate_answer(query: str, context_chunks: list, user_template: Optional[str] = None, retry_count: int = 0) -> str:
    if retry_count == 1:
        context_chunks = [_light_sanitize(ch)[:1000] for ch in context_chunks[:4]]
    elif retry_count == 2:
        context_chunks = [_light_sanitize(ch)[:500] for ch in context_chunks[:3]]
    wrapped = [_wrap_guardrail(ch) for ch in context_chunks]
    prompt = _build_prompt(query, wrapped, user_template=user_template)
    try:
        dbx_client = get_databricks_client()
        print(f"DEBUG: Databricks client initialized", flush=True)
        has_custom_template = bool((user_template or "").strip())
        system_msg = _SYSTEM_MSG_CUSTOM_TEMPLATE if has_custom_template else _SYSTEM_MSG
        messages = [
            ChatMessage(role=ChatMessageRole.SYSTEM, content=system_msg),
            ChatMessage(role=ChatMessageRole.USER, content=prompt),
        ]
        print(f"DEBUG: Calling serving endpoint {LLM_MODEL}", flush=True)
        response = dbx_client.serving_endpoints.query(
            name=LLM_MODEL,
            messages=messages,
            temperature=0.1,
            max_tokens=4096,
        )
        print(f"DEBUG: Response received: {type(response)}", flush=True)
        # Databricks SDK returns QueryEndpointResponse with nested SDK objects.
        # Access attributes directly rather than converting to dict.
        if hasattr(response, "choices") and response.choices:
            choice = response.choices[0]
            # ChatChoice has a .message attribute (ChatMessage) with .content
            if hasattr(choice, "message") and hasattr(choice.message, "content"):
                answer_text = choice.message.content or ""
                if _needs_mop_continuation(answer_text):
                    try:
                        answer_text = _continue_mop_answer(query, answer_text, user_template=user_template)
                    except Exception as cont_err:
                        print(f"WARN: Continuation attempt failed: {cont_err}", flush=True)
                return answer_text
            elif hasattr(choice, "text"):
                answer_text = choice.text or ""
                if _needs_mop_continuation(answer_text):
                    try:
                        answer_text = _continue_mop_answer(query, answer_text, user_template=user_template)
                    except Exception as cont_err:
                        print(f"WARN: Continuation attempt failed: {cont_err}", flush=True)
                return answer_text
            else:
                return str(choice)
        elif hasattr(response, "predictions") and response.predictions:
            return str(response.predictions[0])
        else:
            # Last-resort: serialize whatever came back
            try:
                d = response.as_dict()
            except AttributeError:
                d = vars(response) if hasattr(response, "__dict__") else {}
            return json.dumps(d, default=str)
    except Exception as e:
        err_text = str(e)
        if _is_timeout_error(err_text) and retry_count < 2:
            print(f"WARN: Generation timed out, retrying with lighter context (attempt {retry_count + 2})", flush=True)
            return generate_answer(query, context_chunks, user_template=user_template, retry_count=retry_count + 1)

        if _is_timeout_error(err_text):
            raise HTTPException(
                status_code=504,
                detail="Databricks generation timed out after retries. Try again or reduce the request size.",
            ) from e

        # databricks-sdk may raise AttributeError like:
        # "'Unauthenticated' object has no attribute 'message'"
        # when wrapping API errors. Map those to actionable HTTP statuses.
        if "Unauthenticated" in err_text and "has no attribute 'message'" in err_text:
            raise HTTPException(
                status_code=401,
                detail="Databricks authentication failed. Check the Change Management workspace and Key Vault token.",
            )
        if "PermissionDenied" in err_text and "has no attribute 'message'" in err_text:
            raise HTTPException(
                status_code=403,
                detail="Databricks permission denied. Verify token permissions for the serving endpoint.",
            )

        error_msg = f"LLM generation failed: {err_text}"
        print(f"ERROR in generate_answer: {error_msg}", flush=True)
        import traceback
        traceback.print_exc()
        if "input_guardrail_triggered" in err_text and retry_count < 2:
            return generate_answer(query, context_chunks, user_template=user_template, retry_count=retry_count + 1)
        raise HTTPException(status_code=500, detail=error_msg)


def generate_revised_answer(
    query: str,
    current_mop: str,
    current_notes: str,
    feedback_text: str,
    context_chunks: list,
    user_template: Optional[str] = None,
) -> str:
    wrapped = [_wrap_guardrail(ch) for ch in context_chunks]
    context = "\n\n---\n\n".join(wrapped)
    template_text = (user_template or "").strip()
    prompt = f"""You are revising an existing Method of Procedure (MOP) based on explicit user feedback.

Rules:
- Apply the user's requested changes to the current MOP.
- Preserve correct details already present unless the user explicitly asks to change them.
- Use historical examples only for style and step patterns, never as a source of new factual values.
- Do not invent hostnames, IPs, environments, commands, credentials, dates, or contacts.
- Keep the response split into execution-ready Section 1 and Section 2 implementer notes.
- Keep the complete operational MOP, including the Communication Plan, in Section 1; keep Section 2 exclusively for implementer notes.
- Use standard Markdown without emoji, decorative symbols, or ornamental separator lines; preserve template formatting and technical syntax.
- Always append a final section heading exactly as: "## IMPLEMENTER NOTES".
- If a custom template is provided, preserve its headings and section order.
- Put assumptions, risks, and missing data only in implementer notes.

## HISTORICAL MOP EXAMPLES
{context}

## ORIGINAL CHANGE REQUEST
{query}

## CURRENT SECTION 1 MOP
{current_mop}

## CURRENT SECTION 2 IMPLEMENTER NOTES
{current_notes or 'No implementer notes provided.'}

## USER FEEDBACK / MODIFICATION REQUEST
{feedback_text}

## TEMPLATE PREFERENCE
{template_text if template_text else 'General'}
""".strip()

    try:
        dbx_client = get_databricks_client()
        has_custom_template = bool(template_text and template_text.lower() not in {"general", "default", "na", "n/a"})
        system_msg = _SYSTEM_MSG_CUSTOM_TEMPLATE if has_custom_template else _SYSTEM_MSG
        response = dbx_client.serving_endpoints.query(
            name=LLM_MODEL,
            messages=[
                ChatMessage(role=ChatMessageRole.SYSTEM, content=system_msg),
                ChatMessage(role=ChatMessageRole.USER, content=prompt),
            ],
            temperature=0.1,
            max_tokens=4096,
        )
        if hasattr(response, "choices") and response.choices:
            choice = response.choices[0]
            if hasattr(choice, "message") and hasattr(choice.message, "content"):
                return choice.message.content or ""
            if hasattr(choice, "text"):
                return choice.text or ""
            return str(choice)
        if hasattr(response, "predictions") and response.predictions:
            return str(response.predictions[0])
        try:
            data = response.as_dict()
        except AttributeError:
            data = vars(response) if hasattr(response, "__dict__") else {}
        return json.dumps(data, default=str)
    except Exception as e:
        err_text = str(e)
        if "Unauthenticated" in err_text and "has no attribute 'message'" in err_text:
            raise HTTPException(
                status_code=401,
                detail="Databricks authentication failed. Check the Change Management workspace and Key Vault token.",
            )
        if "PermissionDenied" in err_text and "has no attribute 'message'" in err_text:
            raise HTTPException(
                status_code=403,
                detail="Databricks permission denied. Verify token permissions for the serving endpoint.",
            )

        raise HTTPException(status_code=500, detail=f"MOP revision failed: {err_text}")


def build_top_matches(retrieved: list) -> list[RetrievalMatchResponse]:
    top_matches = []
    for row in retrieved[:3]:
        top_matches.append(
            RetrievalMatchResponse(
                change_id=str(row.get("change_id") or "Unknown"),
                score=round(float(row.get("score", 0.0)) * 100, 2),
                section=str(row.get("section") or "Unknown"),
                change_type=str(row.get("change_type") or "Unknown"),
                tool=str(row.get("tool") or "Unknown"),
                environment=str(row.get("environment") or "Unknown"),
                snippet=build_change_description(row),
            )
        )
    return top_matches


def build_mop_response(answer: str, retrieved: list, confidence: dict, query_text: str) -> MOPResponse:
    structure = evaluate_answer_structure(answer)
    checks, validation_score = validate_output(answer)
    confidence = recompute_final_confidence(confidence, structure["score"], validation_score)
    reasons, tips = _analyze_confidence_with_llm(query_text, answer, retrieved, confidence, structure)
    confidence["reasons"] = reasons
    confidence["improvement_tips"] = tips
    mop_text, notes_text = split_mop_sections(answer)
    ai_review_checklist = build_ai_review_checklist(
        query_text=query_text,
        answer_text=mop_text,
        notes_text=notes_text,
        retrieved=retrieved,
        confidence=confidence,
        structure=structure,
        checks=checks,
    )

    return MOPResponse(
        mop=mop_text,
        implementer_notes=notes_text,
        confidence=ConfidenceResponse(
            score=confidence["score"],
            cosine_score=confidence["cosine_score"],
            label=confidence["label"],
            top_score=confidence["top_score"],
            avg_score=confidence["avg_score"],
            section_diversity=confidence["section_diversity"],
            reasons=confidence["reasons"],
            improvement_tips=confidence["improvement_tips"],
        ),
        structure=StructureResponse(
            score=structure["score"],
            sections_found=structure["sections_found"],
            sections_expected=structure["sections_expected"],
        ),
        validation=ValidationResponse(score=validation_score, checks=checks),
        top_retrieval_matches=build_top_matches(retrieved),
        ai_review_checklist=ai_review_checklist,
    )


def split_mop_sections(text: str) -> tuple:
    if not text:
        return "", ""

    note_markers = [
        # The warning emoji is optional; without the group the '?' would only make the
        # variation selector optional and require a literal ⚠.
        r"(?m)^\s*#{1,6}\s*(?:\u26a0\ufe0f?\s*)?PART\s*2\s*:",
        r"##\s*IMPLEMENTER\s+NOTES\b",
        r"\bIMPLEMENTER\s+NOTES\b\s*:?",
    ]

    split_idx = None
    for pattern in note_markers:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match and (split_idx is None or match.start() < split_idx):
            split_idx = match.start()

    if split_idx is None:
        return text.strip(), ""

    part1 = text[:split_idx].strip()
    part2 = text[split_idx:].strip()
    return part1, part2


# ═══════════════════════════════════════════════════════════════════════════════
# API ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════════════
@router.get("/health")
def health():
    _ensure_initialized()
    host = DATABRICKS_HOST
    return {
        "status": "ok",
        "chunks_loaded": vector_search_index.describe().get("status", {}).get("indexed_row_count", 0),
        "model": LLM_MODEL,
        "databricks_configured": bool(host and DATABRICKS_TOKEN_SECRET_NAME),
    }


@router.post("/generate-mop", response_model=MOPResponse)
async def generate_mop(
    http_request: Request,
    summary: Optional[str] = Form(None),
    description: Optional[str] = Form(""),
    template: Optional[str] = Form(None),
    poc: Optional[str] = Form(""),
    to: Optional[str] = Form(None),
    cc: Optional[str] = Form(None),
    bcc: Optional[str] = Form(None),
    change_type: Optional[str] = Form("General"),
    top_k: Optional[str] = Form(None),
    change_form: Optional[str] = Form(None),
    change_form_file: Optional[UploadFile] = File(None),
):
    """Full RAG pipeline: retrieve → generate → score → return structured MOP."""
    payload: Optional[MOPRequest] = None

    content_type = (http_request.headers.get("content-type") or "").lower()
    if "application/json" in content_type:
        try:
            json_body = await http_request.json()
        except Exception:
            json_body = None
        if isinstance(json_body, dict):
            try:
                payload = MOPRequest.model_validate(json_body)
            except ValidationError as exc:
                raise HTTPException(status_code=422, detail=json.loads(exc.json())) from exc

    if payload is None:
        if not (summary or "").strip():
            raise HTTPException(status_code=400, detail="summary is required")
        submitted_form = await http_request.form()
        payload = MOPRequest(
            summary=(summary or "").strip(),
            description=(description or "").strip(),
            template=template,
            poc=_normalize_form_poc(poc),
            to=_normalize_form_poc(to) if "to" in submitted_form else None,
            cc=_normalize_form_poc(cc) if "cc" in submitted_form else None,
            bcc=_normalize_form_poc(bcc) if "bcc" in submitted_form else None,
            change_type=(change_type or "General").strip() or "General",
            change_form=_parse_change_form_json(change_form),
            top_k=_parse_optional_int(top_k, TOP_K),
        )

    firewall_change = (payload.change_type or "").strip().lower() == "firewall"
    change_form_excerpt = ""
    if change_form_file and (change_form_file.filename or "").strip():
        change_form_excerpt = await _extract_change_form_excerpt(change_form_file)

    if not payload.summary.strip():
        raise HTTPException(status_code=400, detail="summary is required")

    if not firewall_change and not (payload.description or "").strip():
        raise HTTPException(status_code=400, detail="description is required for non-Firewall change types")

    # Build query from UI fields
    poc_values = normalize_poc_values(payload.poc)
    query = build_change_query(
        payload.summary,
        payload.description or "",
        poc_values,
        payload.change_type or "General",
        payload.template,
        change_form_excerpt=change_form_excerpt,
        recipients=_recipient_groups(payload),
    )

    template_input = (payload.template or "").strip()
    use_custom_template = bool(template_input and template_input.lower() not in {"general", "default", "na", "n/a"})

    # Retrieve
    retrieved = retrieve(query, top_k=payload.top_k or TOP_K)
    confidence = compute_confidence(retrieved, query_text=query)

    # Sanitize & trim context
    chunks = [sanitize_text(r["chunk_text"]) for r in retrieved]
    chunks = trim_context(chunks, max_chars=MAX_CONTEXT_CHARS)

    # Generate
    answer = generate_answer(query, chunks, user_template=template_input if use_custom_template else None)

    if use_custom_template and not _looks_like_template_followed(answer, template_input):
        print("DEBUG: Custom template drift detected, rewriting to template format", flush=True)
        answer = _rewrite_to_user_template(query, answer, template_input)

    return build_mop_response(answer, retrieved, confidence, query)


@router.post("/mop-feedback", response_model=MOPResponse)
def submit_mop_feedback(request: MOPFeedbackRequest):
    if request.action.strip().lower() != "modify":
        raise HTTPException(status_code=400, detail="Only modify feedback updates the MOP through this endpoint.")

    feedback_text = (request.modified_mop or request.feedback or "").strip()
    if not feedback_text:
        raise HTTPException(status_code=400, detail="Modification details are required.")

    poc_values = normalize_poc_values(request.poc)
    try:
        from src.feedback import persist_change_feedback

        persist_change_feedback(
            _feedback_record(request, "mop-feedback", poc_values),
            channel="remedy",
            kind="submit",
        )
    except Exception:
        pass

    query = build_change_query(
        request.summary,
        request.description,
        poc_values,
        request.change_type or "General",
        request.template,
        recipients=_recipient_groups(request),
    )
    template_input = (request.template or "").strip()
    use_custom_template = bool(template_input and template_input.lower() not in {"general", "default", "na", "n/a"})

    retrieved = retrieve(query, top_k=request.top_k or TOP_K)
    confidence = compute_confidence(retrieved, query_text=query)
    chunks = [sanitize_text(r["chunk_text"]) for r in retrieved]
    chunks = trim_context(chunks, max_chars=MAX_CONTEXT_CHARS)
    revised_answer = generate_revised_answer(
        query,
        request.current_mop,
        request.current_implementer_notes or "",
        feedback_text,
        chunks,
        user_template=template_input if use_custom_template else None,
    )

    if use_custom_template and not _looks_like_template_followed(revised_answer, template_input):
        revised_answer = _rewrite_to_user_template(query, revised_answer, template_input)

    return build_mop_response(revised_answer, retrieved, confidence, query)


@router.post("/mop-feedback-log", response_model=MOPFeedbackLogResponse)
def log_mop_feedback(request: MOPFeedbackRequest):
    action = request.action.strip().lower()
    if action not in {"accept", "reject"}:
        raise HTTPException(status_code=400, detail="Only accept and reject actions are supported by this endpoint.")

    if action == "reject" and not (request.feedback or "").strip():
        raise HTTPException(status_code=400, detail="Rejection feedback is required.")

    poc_values = normalize_poc_values(request.poc)
    logged_at = append_feedback_log(
        _feedback_record(request, "mop-feedback-log", poc_values),
        channel="remedy",
    )
    return MOPFeedbackLogResponse(status="logged", action=action, logged_at=logged_at)


# ═══════════════════════════════════════════════════════════════════════════════
# IPCENTRE MOP ENDPOINTS (docx-based historical MOPs, see ipcentre_rag/)
# ═══════════════════════════════════════════════════════════════════════════════
# These mirror /change-management/generate-mop, /change-management/mop-feedback and
# /change-management/mop-feedback-log but
# retrieve/generate from the ipcentre_rag pipeline instead of the CSV RAG dataset,
# then reuse the scoring/checklist helpers above so the response still matches
# MOPResponse (what the IPCentre tab in ChangeRequestUI.tsx expects).
try:
    from ipcentre_rag.config import REQUIRED_SECTIONS, TOP_K_MOPS, TOP_N_PER_SECTION
    from ipcentre_rag.docx_writer import (
        build_docx_from_mop_response,
        extract_change_summary,
    )
    from ipcentre_rag.llm_generator import IpcentreMopGenerator, validate_generated_mop

    DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    class MopToDocxRequest(BaseModel):
        """Accepts a /change-management/ipcentre/generate-mop response body as-is."""

        mop: str = Field(..., min_length=1)
        implementer_notes: Optional[str] = ""
        summary: Optional[str] = ""
        include_implementer_notes: bool = True

    def _docx_filename(title: str) -> str:
        # Title is user/LLM text landing in a response header, so strip anything unsafe.
        safe_title = re.sub(r"[^A-Za-z0-9 _-]", "", title or "").strip()[:40] or "MOP"
        return f"MOP_{safe_title}_{datetime.now(timezone.utc).strftime('%Y-%m-%d')}.docx"

    _ipcentre_vector_search_index = None
    _ipcentre_initialization_lock = threading.Lock()
    _ipcentre_generator: Optional[IpcentreMopGenerator] = None

    IPCENTRE_VECTOR_SEARCH_COLUMNS = [
        "chunk_id",
        "chunk_text",
        "change_id",
        "section",
        "change_type",
        "title",
        "site",
        "year",
        "tool",
        "environment",
        "file_name",
        "file_path",
        "token_count",
        "customer",
        "source_type",
    ]
    IPCENTRE_INDEX_SECTION_MAP = {
        "overview": "change_description",
        "risk": "risk_assessment",
        "prechecks": "prechecks",
        "execution": "implementation",
        "rollback": "backout",
        "validation": "validation",
    }

    def _ensure_ipcentre_initialized():
        global _ipcentre_vector_search_index
        if _ipcentre_vector_search_index is not None:
            return _ipcentre_vector_search_index
        if not IPCENTRE_VECTOR_SEARCH_ENDPOINT or not IPCENTRE_VECTOR_SEARCH_INDEX:
            raise HTTPException(
                status_code=503,
                detail="IPCentre Databricks Vector Search is not configured for this environment.",
            )
        with _ipcentre_initialization_lock:
            if _ipcentre_vector_search_index is None:
                client = VectorSearchClient(
                    workspace_url=DATABRICKS_HOST,
                    personal_access_token=_get_databricks_token(),
                )
                _ipcentre_vector_search_index = client.get_index(
                    endpoint_name=IPCENTRE_VECTOR_SEARCH_ENDPOINT,
                    index_name=IPCENTRE_VECTOR_SEARCH_INDEX,
                )
        return _ipcentre_vector_search_index

    def _retrieve_ipcentre_matches(query: str, top_k: Optional[int] = None) -> list[dict]:
        index = _ensure_ipcentre_initialized()
        requested_mops = max(1, int(top_k or TOP_K_MOPS))
        response = index.similarity_search(
            query_text=str(query),
            columns=IPCENTRE_VECTOR_SEARCH_COLUMNS,
            num_results=requested_mops * TOP_N_PER_SECTION,
            query_type="ANN",
            filters={"customer": "Allegion", "source_type": "sharepoint_mop"},
        )
        columns = [column["name"] for column in response["manifest"]["columns"]]
        return [
            {
                **row,
                "change_id": row.get("change_id") or "Unknown",
                "change_type": row.get("change_type") or "General",
                "section": row.get("section") or "Unknown",
                "chunk_text": row.get("chunk_text") or "",
                "score": float(row.get("score") or 0.0),
            }
            for values in response.get("result", {}).get("data_array", [])
            for row in [dict(zip(columns, values))]
        ]

    def _ipcentre_matches_to_sections(matches: list[dict]) -> dict[str, list[str]]:
        """Adapt indexed chunks into the section buckets expected by the generator."""
        sections = {section: [] for section in REQUIRED_SECTIONS}
        for index_section, prompt_section in IPCENTRE_INDEX_SECTION_MAP.items():
            for match in matches:
                text = (match.get("chunk_text") or "").strip()
                if match.get("section") != index_section or not text:
                    continue
                if len(sections[prompt_section]) < TOP_N_PER_SECTION:
                    sections[prompt_section].append(text)
        return sections

    def _get_ipcentre_generator() -> IpcentreMopGenerator:
        global _ipcentre_generator
        if _ipcentre_generator is None:
            _ipcentre_generator = IpcentreMopGenerator(token=_get_databricks_token())
        return _ipcentre_generator

    def _ipcentre_matches_to_retrieved(matches: list[dict]) -> list[dict]:
        """Adapt Databricks chunk hits to the shared retrieval response shape."""
        return [
            {
                "chunk_text": f"[Section: {section}]\n{text[:600]}",
                "change_id": match.get("change_id") or "Unknown",
                "change_type": match.get("change_type") or "General",
                "tool": match.get("tool") or "ipcentre",
                "environment": match.get("environment") or match.get("year") or "Unknown",
                "section": section,
                "score": match.get("score", 0.0),
            }
            for match in matches
            for text in [(match.get("chunk_text") or "").strip()]
            for section in [IPCENTRE_INDEX_SECTION_MAP.get(match.get("section"), match.get("section") or "Unknown")]
            if text
        ]

    _CRQ_NUMBER_RE = re.compile(r"\b(CHG\d+|CRQ\d+)\b", re.IGNORECASE)
    _PLANNED_WINDOW_RE = re.compile(r"\b(\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?\s*[A-Za-z/+\-0-9:]*)?)\b")

    def _ipcentre_change_metadata(change_summary: str, change_body: str, poc_values: list[str], change_type: str) -> str:
        """Build the 'Label: value' lines the frontend's docx table parser looks for.

        Values we cannot reliably derive stay as an explicit placeholder rather than
        blank, matching the pattern already used for the communication plan.
        """
        combined = f"{change_summary}\n{change_body}"
        not_confirmed = "To be confirmed"

        crq_match = _CRQ_NUMBER_RE.search(combined)
        window_match = _PLANNED_WINDOW_RE.search(combined)
        downtime_required = "Yes" if re.search(r"downtime|outage", combined, re.IGNORECASE) else not_confirmed
        vendor_involved = "Yes" if re.search(r"\bvendor\b", combined, re.IGNORECASE) else not_confirmed
        teams_and_vendor = ", ".join(poc_values) if poc_values else not_confirmed

        return "\n".join(
            [
                f"Customer Name: {not_confirmed}",
                f"Change Record/RFC Number: {crq_match.group(1) if crq_match else not_confirmed}",
                f"Planned Implementation Date/Time (with Time zone): {window_match.group(1) if window_match else not_confirmed}",
                f"Approx Duration of change in hours: {not_confirmed}",
                f"MOP Written By: {not_confirmed}",
                f"Peer Reviewed By: {not_confirmed}",
                f"MOP Written Date: {date.today().isoformat()}",
                "Did MOP was modified: No",
                "MOP Version: 1.0",
                f"Affected services/CI: {not_confirmed}",
                f"Teams and Vendor (if any): {teams_and_vendor}",
                f"Resource Name (If assigned): {not_confirmed}",
                f"Downtime Required: {downtime_required}",
                f"CRQ/RFC Type: {change_type or 'General'}",
                f"Is Vendor involved in implementation?: {vendor_involved}",
                f"Does the change affect a Critical CI or Business service?: {not_confirmed}",
                f"How familiar is this type of change?: {not_confirmed}",
                f"How complex will it be to (Roll back) back-out the change: {not_confirmed}",
                f"Backup type Available: {not_confirmed}",
            ]
        )

    def _ipcentre_generated_to_markdown(
        change_summary: str, change_body: str, generated: dict, validation: dict, poc_values: list[str], change_type: str,
        recipients: Optional[dict[str, list[str]]] = None,
    ) -> str:
        def _bullets(value: Any) -> str:
            if isinstance(value, list):
                return "\n".join(f"- {item}" for item in value) or "- Not specified"
            return str(value).strip() or "Not specified"

        def _steps(value: Any) -> str:
            if isinstance(value, list):
                return "\n".join(f"{i}. {item}" for i, item in enumerate(value, 1)) or "1. Not specified"
            return str(value).strip() or "Not specified"

        missing_block = "\n".join(f"- Missing: {item}" for item in validation["missing"]) or "- None"

        # The model often already prefixes its own "Risk Assessment:" label.
        risk_text = str(generated.get("risk_assessment") or "Not specified").strip()
        risk_text = re.sub(r"^risk\s+assessment\s*:\s*", "", risk_text, flags=re.IGNORECASE)
        metadata_block = _ipcentre_change_metadata(change_summary, change_body, poc_values, change_type)
        communication_plan = _communication_recipients(recipients)
        communication_plan += (
            "\nNotify the recipients above before and after the maintenance window."
            if communication_plan
            else "Notify change requester / POC before and after the maintenance window."
        )

        # Only add these fallbacks if the model didn't already cover them inside risk_text.
        impact_line = (
            "" if re.search(r"impact\s+assessment\s*:", risk_text, re.IGNORECASE)
            else "Impact Assessment: Not assessed - manual review required\n"
        )
        availability_line = (
            "" if re.search(r"service\s+availability\s*:", risk_text, re.IGNORECASE)
            else "Service Availability: Not assessed - manual review required\n"
        )

        return f"""## Change Summary
{change_summary.strip()}

## Change Metadata
{metadata_block}

Change Description
{str(generated.get("description") or "").strip() or "Not specified"}

Business Justification
{str(generated.get("business_justification") or "").strip() or "Not specified"}

## Device Details
Refer to the change request for the affected device(s)/circuit(s).

## Pre-Checks
{_bullets(generated.get("pre_checks"))}

## Implementation Steps
{_steps(generated.get("implementation_steps"))}

## Validation Steps
{_bullets(generated.get("validation_plan"))}

## Backout Plan
{_bullets(generated.get("backout_plan"))}

## Communication Plan
{communication_plan}

## PART 2: IMPLEMENTER NOTES

### Notes & Assumptions
Risk Assessment: {risk_text}
{impact_line}{availability_line}
### Missing Information
{missing_block}
"""

    def _generate_ipcentre_content(
        summary: str, body: str, top_k: Optional[int], business_justification: str = ""
    ) -> tuple[dict, dict, list]:
        """Run classification + retrieval + generation, returning the raw pipeline artifacts."""
        matches = _retrieve_ipcentre_matches(f"{summary}\n{body}".strip(), top_k=top_k)
        sections = _ipcentre_matches_to_sections(matches)
        generated = _get_ipcentre_generator().generate(summary, body, sections, business_justification)
        validation = validate_generated_mop(summary, body, generated)
        return generated, validation, matches

    def _run_ipcentre_pipeline(
        summary: str,
        body: str,
        top_k: Optional[int],
        template: Optional[str],
        poc_values: list[str],
        change_type: str,
        business_justification: str = "",
        recipients: Optional[dict[str, list[str]]] = None,
    ) -> MOPResponse:
        query = build_change_query(
            summary, body, poc_values, change_type or "General", template, recipients=recipients
        )
        instructions = _recipient_instructions(recipients)
        generation_body = f"{body}\n\n{instructions}" if instructions else body
        generated, validation, matches = _generate_ipcentre_content(
            summary, generation_body, top_k, business_justification
        )

        answer = _ipcentre_generated_to_markdown(
            summary, body, generated, validation, poc_values, change_type or "General", recipients
        )
        retrieved = _ipcentre_matches_to_retrieved(matches)
        confidence = compute_confidence(retrieved, query_text=query)
        return build_mop_response(answer, retrieved, confidence, query)

    async def _load_ipcentre_payload(http_request: Request, model):
        """Parse+validate the JSON body tolerating raw control characters, which appear
        whenever multi-line text is pasted straight into summary/description."""
        raw = await http_request.body()
        if not raw.strip():
            raise HTTPException(status_code=400, detail="Request body is required.")
        try:
            data = json.loads(raw.decode("utf-8"), strict=False)
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise HTTPException(status_code=400, detail=f"Invalid JSON body: {exc}") from exc
        if not isinstance(data, dict):
            raise HTTPException(status_code=400, detail="JSON body must be an object.")
        try:
            return model.model_validate(data)
        except ValidationError as exc:
            raise HTTPException(status_code=422, detail=json.loads(exc.json())) from exc

    @router.post(
        "/ipcentre/generate-mop",
        response_model=MOPResponse,
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {"application/json": {"schema": MOPRequest.model_json_schema()}},
            }
        },
    )
    async def ipcentre_generate_mop(http_request: Request):
        request = await _load_ipcentre_payload(http_request, MOPRequest)
        if not request.summary.strip():
            raise HTTPException(status_code=400, detail="summary is required")
        poc_values = normalize_poc_values(request.poc)
        try:
            return _run_ipcentre_pipeline(
                request.summary,
                request.description or "",
                request.top_k,
                request.template,
                poc_values,
                request.change_type or "General",
                request.business_justification or "",
                recipients=_recipient_groups(request),
            )
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"IPCentre MOP generation failed: {exc}") from exc

    @router.post(
        "/ipcentre/mop-feedback",
        response_model=MOPResponse,
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {"application/json": {"schema": MOPFeedbackRequest.model_json_schema()}},
            }
        },
    )
    async def ipcentre_mop_feedback(http_request: Request):
        request = await _load_ipcentre_payload(http_request, MOPFeedbackRequest)
        if request.action.strip().lower() != "modify":
            raise HTTPException(status_code=400, detail="Only modify feedback updates the MOP through this endpoint.")

        feedback_text = (request.modified_mop or request.feedback or "").strip()
        if not feedback_text:
            raise HTTPException(status_code=400, detail="Modification details are required.")

        poc_values = normalize_poc_values(request.poc)
        try:
            from src.feedback import persist_change_feedback

            persist_change_feedback(
                _feedback_record(request, "ipcentre-mop-feedback", poc_values),
                channel="ipcentre",
                kind="submit",
            )
        except Exception:
            pass
        combined_body = f"{request.description}\n\nRequested change: {feedback_text}"
        return _run_ipcentre_pipeline(
            request.summary,
            combined_body,
            request.top_k,
            request.template,
            poc_values,
            request.change_type or "General",
            request.business_justification or "",
            recipients=_recipient_groups(request),
        )

    @router.post(
        "/ipcentre/mop-feedback-log",
        response_model=MOPFeedbackLogResponse,
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {"application/json": {"schema": MOPFeedbackRequest.model_json_schema()}},
            }
        },
    )
    async def ipcentre_log_mop_feedback(http_request: Request):
        request = await _load_ipcentre_payload(http_request, MOPFeedbackRequest)
        action = request.action.strip().lower()
        if action not in {"accept", "reject"}:
            raise HTTPException(status_code=400, detail="Only accept and reject actions are supported by this endpoint.")
        if action == "reject" and not (request.feedback or "").strip():
            raise HTTPException(status_code=400, detail="Rejection feedback is required.")
        poc_values = normalize_poc_values(request.poc)
        logged_at = append_feedback_log(
            _feedback_record(request, "ipcentre-mop-feedback-log", poc_values),
            channel="ipcentre",
        )
        return MOPFeedbackLogResponse(status="logged", action=action, logged_at=logged_at)

    @router.post(
        "/ipcentre/generate-mop-docx",
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {"application/json": {"schema": MOPRequest.model_json_schema()}},
            }
        },
        responses={200: {"content": {DOCX_MEDIA_TYPE: {"schema": {"type": "string", "format": "binary"}}}}},
    )
    async def ipcentre_generate_mop_docx(http_request: Request):
        """Same pipeline as /change-management/ipcentre/generate-mop, returned as a downloadable .docx."""
        request = await _load_ipcentre_payload(http_request, MOPRequest)
        if not request.summary.strip():
            raise HTTPException(status_code=400, detail="summary is required")

        poc_values = normalize_poc_values(request.poc)
        response = _run_ipcentre_pipeline(
            request.summary,
            request.description or "",
            request.top_k,
            request.template,
            poc_values,
            request.change_type or "General",
            request.business_justification or "",
            recipients=_recipient_groups(request),
        )
        # Reuse the full markdown->docx renderer so this matches /ipcentre/mop-to-docx
        # (Device Details, Missing Information, and Part 2 notes were previously dropped).
        document_bytes = build_docx_from_mop_response(
            response.mop,
            response.implementer_notes,
            change_summary=request.summary,
        )

        return Response(
            content=document_bytes,
            media_type=DOCX_MEDIA_TYPE,
            headers={"Content-Disposition": f'attachment; filename="{_docx_filename(request.summary)}"'},
        )

    @router.post(
        "/ipcentre/mop-to-docx",
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {"application/json": {"schema": MopToDocxRequest.model_json_schema()}},
            }
        },
        responses={200: {"content": {DOCX_MEDIA_TYPE: {"schema": {"type": "string", "format": "binary"}}}}},
    )
    async def ipcentre_mop_to_docx(http_request: Request):
        """Render an existing generate-mop JSON response as .docx (no LLM re-run)."""
        request = await _load_ipcentre_payload(http_request, MopToDocxRequest)
        if not request.mop.strip():
            raise HTTPException(status_code=400, detail="mop is required")

        document_bytes = build_docx_from_mop_response(
            request.mop,
            request.implementer_notes or "",
            change_summary=request.summary or "",
            include_implementer_notes=request.include_implementer_notes,
        )
        title = request.summary or extract_change_summary(request.mop)
        return Response(
            content=document_bytes,
            media_type=DOCX_MEDIA_TYPE,
            headers={"Content-Disposition": f'attachment; filename="{_docx_filename(title)}"'},
        )

except Exception as exc:  # noqa: BLE001 - ipcentre flow is optional, remedy flow must keep working
    print(f"IPCentre MOP endpoints not registered ({exc}).")


app.include_router(router)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
