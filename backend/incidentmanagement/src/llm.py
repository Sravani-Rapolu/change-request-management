from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from dataclasses import field
from typing import List
from urllib import error as urllib_error
from urllib import request

from .predict import Recommendation, SimilarCase

DEFAULT_LLM_MODEL = "databricks-claude-sonnet-4-5"


@dataclass
class GeneratedRecommendation:
    best_workflow: str
    confidence: float
    rationale: str
    summary: str = ""
    next_steps: List[str] = field(default_factory=list)
    detailed_resolution_steps: List[str] = field(default_factory=list)
    needs_human_review: bool = False


def _safe_json_extract(text: str) -> dict:
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("LLM response did not include valid JSON.")
    return json.loads(text[start : end + 1])


_URL_RE = re.compile(r"https?://[^\s<]+|www\.[^\s<]+", re.IGNORECASE)
_ANGLE_RE = re.compile(r"<[^>]+>")
_LONG_NUM_RE = re.compile(r"\b\d{4,}\b")
_EMAIL_RE = re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")


def _sanitize_text(value: object) -> str:
    text = str(value)
    text = _URL_RE.sub("[URL]", text)
    text = _ANGLE_RE.sub("[REDACTED]", text)
    text = _EMAIL_RE.sub("[EMAIL]", text)
    text = _LONG_NUM_RE.sub("[NUMBER]", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _sanitize_ticket(ticket: dict) -> dict:
    return {key: _sanitize_text(value) for key, value in ticket.items()}


def _sanitize_case_text(text: str) -> str:
    return _sanitize_text(text)


# ---------------------------------------------------------------------------
# Resolution extraction from historical case text
# ---------------------------------------------------------------------------
_RESOLUTION_PATTERNS = [
    re.compile(r"resolution\s*(communication|summary)[:\s]*(.+?)(?=(?:clearedevent|automation\s*output|monitoring\s*alert|$))", re.IGNORECASE | re.DOTALL),
    re.compile(r"steps\s*taken\s*to\s*resolve[^:]*[:\s]*(.+?)(?=(?:outcome|next\s*steps|method\s*of|$))", re.IGNORECASE | re.DOTALL),
    re.compile(r"outcome\s*of\s*issue[^:]*[:\s]*(.+?)(?=(?:next\s*steps|method\s*of|direct\s*communication|$))", re.IGNORECASE | re.DOTALL),
    re.compile(r"(?:alert\s*(?:is\s*)?cleared|backup\s*(?:is\s*)?completed|reran\s*the\s*(?:nsx\s*)?backup)[^.]*\.?[^.]*", re.IGNORECASE),
]


def _extract_resolution_text(text: str) -> str:
    """Extract resolution-relevant snippets from a historical case work log."""
    snippets: list[str] = []
    for pattern in _RESOLUTION_PATTERNS:
        for m in pattern.finditer(text):
            # Use the last captured group (the actual resolution content).
            snippet = m.group(m.lastindex or 0).strip() if m.lastindex else m.group(0).strip()
            if snippet and len(snippet) > 10:
                snippets.append(snippet)
    if snippets:
        combined = " | ".join(dict.fromkeys(snippets))  # deduplicate while preserving order
        return _sanitize_text(combined)[:600]
    return ""


def _build_case_block(case: "SimilarCase") -> str:
    """Build a prompt block for one similar case including resolution details."""
    header = f"- workflow={case.workflow}, similarity={case.similarity:.4f}"
    summary = _sanitize_case_text(case.text)[:300]
    record = case.record or {}
    log_text = str(record.get("log_entry") or record.get("LogEntry") or "")
    resolution = _extract_resolution_text(log_text or case.text)
    if not resolution and log_text.strip():
        resolution = _sanitize_case_text(log_text)[:600]
    lines = [f"{header}, summary={summary}"]
    if resolution:
        lines.append(f"  resolution_details: {resolution}")
    return "\n".join(lines)


def build_generation_prompt(
    ticket: dict,
    candidates: List[Recommendation],
    similar_cases: List[SimilarCase],
) -> str:
    sanitized_ticket = _sanitize_ticket(ticket)
    candidate_lines = "\n".join(
        f"- {c.workflow} (model_confidence={c.confidence:.4f})" for c in candidates
    )
    similar_lines = "\n".join(_build_case_block(s) for s in similar_cases)

    return f"""
You are an incident workflow recommender assistant.
Return JSON only with keys:
best_workflow (string), confidence (number 0-1), summary (string), rationale (string),
next_steps (array of 3-5 short strings), detailed_resolution_steps (array of 4-8 detailed strings),
needs_human_review (boolean).

Ticket:
{json.dumps(sanitized_ticket, ensure_ascii=True)}

Classifier candidates:
{candidate_lines if candidate_lines else '- none'}

Most similar historical tickets:
{similar_lines if similar_lines else '- none'}

Rules:
- Prefer one of the classifier candidate workflows unless evidence strongly indicates another known workflow.
- If confidence < 0.55 or evidence is ambiguous, set needs_human_review=true.
- Keep rationale concise and operationally useful.
- CRITICAL: detailed_resolution_steps MUST be grounded in the actual resolution_details from the similar historical tickets above. Extract specific actions, tools, commands, and procedures that were used to resolve the similar incidents. Do NOT generate generic or hypothetical steps. If no resolution details are available, state what investigation is needed based on the ticket specifics.
""".strip()


def _resolve_endpoint() -> tuple[str, str, bool]:
    """Return (url, bearer_token, is_databricks) for endpoint routing.

    Databricks path (preferred when DATABRICKS_ENDPOINT_URL is set):
      DATABRICKS_ENDPOINT_URL  – full invocations URL, e.g.
        https://<workspace>.azuredatabricks.net/serving-endpoints/<model>/invocations
      DATABRICKS_TOKEN_SECRET_NAME – Key Vault secret name holding the token (preferred)
      DATABRICKS_TOKEN         – personal access token or service-principal secret
                                  (used directly only when *_SECRET_NAME is unset)

    OpenAI-compatible fallback:
      LLM_API_BASE  – base URL (default https://api.openai.com/v1)
      LLM_API_KEY_SECRET_NAME – Key Vault secret name holding the API key (preferred)
      LLM_API_KEY   – bearer token (used directly only when *_SECRET_NAME is unset)
    """
    databricks_url = os.getenv("DATABRICKS_ENDPOINT_URL", "").strip()
    if not databricks_url:
        endpoint_mapping = os.getenv("DATABRICKS_MODEL_ENDPOINTS", "").strip()
        if endpoint_mapping:
            try:
                configured_endpoints = json.loads(endpoint_mapping)
            except json.JSONDecodeError as exc:
                raise ValueError("DATABRICKS_MODEL_ENDPOINTS must be valid JSON.") from exc

            if not isinstance(configured_endpoints, dict):
                raise ValueError("DATABRICKS_MODEL_ENDPOINTS must be a JSON object.")

            configured_model = os.getenv("LLM_MODEL", "").strip()
            if configured_model:
                databricks_url = str(configured_endpoints.get(configured_model, "")).strip()
                if not databricks_url:
                    raise ValueError(
                        f"LLM_MODEL '{configured_model}' is not configured in "
                        "DATABRICKS_MODEL_ENDPOINTS."
                    )
            elif len(configured_endpoints) == 1:
                databricks_url = str(next(iter(configured_endpoints.values()))).strip()
            else:
                raise ValueError(
                    "Set LLM_MODEL when DATABRICKS_MODEL_ENDPOINTS contains multiple endpoints."
                )

    if databricks_url:
        from . import keyvault

        token = keyvault.get_secret_or_env("DATABRICKS_TOKEN_SECRET_NAME", "DATABRICKS_TOKEN")
        if not token:
            raise ValueError(
                "DATABRICKS_TOKEN is required when DATABRICKS_ENDPOINT_URL is set "
                "(or set DATABRICKS_TOKEN_SECRET_NAME to fetch it from Azure Key Vault)."
            )
        return databricks_url, token, True

    from . import keyvault

    api_key = keyvault.get_secret_or_env("LLM_API_KEY_SECRET_NAME", "LLM_API_KEY")
    if not api_key:
        raise ValueError(
            "Set DATABRICKS_ENDPOINT_URL + DATABRICKS_TOKEN (Databricks) "
            "or LLM_API_BASE + LLM_API_KEY (OpenAI-compatible)."
        )
    api_base = os.getenv("LLM_API_BASE", "https://api.openai.com/v1").rstrip("/")
    return f"{api_base}/chat/completions", api_key, False


def _llm_timeout_sec() -> float:
    raw = os.getenv("LLM_TIMEOUT_SEC", "45").strip()
    try:
        value = float(raw)
    except ValueError:
        value = 45.0
    return max(5.0, min(value, 600.0))


def generate_with_llm(prompt: str) -> GeneratedRecommendation:
    endpoint_url, bearer_token, is_databricks = _resolve_endpoint()
    model = os.getenv("LLM_MODEL", DEFAULT_LLM_MODEL)

    payload = {
        "messages": [
            {"role": "system", "content": "Return only valid JSON."},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
    }
    if not is_databricks:
        payload["model"] = model

    req = request.Request(
        url=endpoint_url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "Authorization": f"Bearer {bearer_token}",
            "Content-Type": "application/json",
        },
    )

    timeout = _llm_timeout_sec()
    try:
        with request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
    except urllib_error.HTTPError as exc:
        error_body = ""
        try:
            error_body = exc.read().decode("utf-8")
        except Exception:
            pass
        if exc.code in (401, 403):
            raise ValueError(
                f"Databricks auth failed (HTTP {exc.code}). "
                "Check that DATABRICKS_TOKEN in your .env is a valid, non-expired "
                "Databricks personal access token with 'Can Query' permission on the "
                f"serving endpoint. Databricks response: {error_body or exc.reason}"
            ) from exc
        raise ValueError(
            f"Databricks endpoint returned HTTP {exc.code}: {error_body or exc.reason}"
        ) from exc
    except urllib_error.URLError as exc:
        # Covers socket.timeout and other network-level failures.
        import socket as _socket
        cause = exc.reason
        if isinstance(cause, _socket.timeout) or "timed out" in str(cause).lower():
            raise ValueError(
                f"LLM request timed out after {timeout:.0f}s. "
                "Increase LLM_TIMEOUT_SEC or check endpoint latency."
            ) from exc
        raise ValueError(f"LLM network error: {cause}") from exc

    body = json.loads(raw)
    content = body["choices"][0]["message"]["content"]
    parsed = _safe_json_extract(content)

    return GeneratedRecommendation(
        best_workflow=str(parsed.get("best_workflow", "")),
        confidence=float(parsed.get("confidence", 0.0)),
        summary=str(parsed.get("summary", "")),
        rationale=str(parsed.get("rationale", "")),
        next_steps=[str(s) for s in parsed.get("next_steps", [])],
        detailed_resolution_steps=[str(s) for s in parsed.get("detailed_resolution_steps", [])],
        needs_human_review=bool(parsed.get("needs_human_review", False)),
    )
