"""Steps 5-6 of ipcentre mops.docx: LLM generation of MOP content + validation."""

import json
import re

from databricks.sdk import WorkspaceClient
from databricks.sdk.config import Config
from databricks.sdk.service.serving import ChatMessage, ChatMessageRole

from .config import DATABRICKS_HOST, DATABRICKS_TOKEN, LLM_MODEL, MAX_CONTEXT_CHARS

GENERATED_FIELDS = [
    "description",
    "business_justification",
    "risk_assessment",
    "pre_checks",
    "implementation_steps",
    "backout_plan",
    "validation_plan",
]

SYSTEM_MSG = (
    "You are an expert IT infrastructure engineer creating Method of Procedure (MOP) content "
    "for network change management, based on retrieved historical MOP examples. "
    "Respond with a single JSON object only, no prose, no markdown code fences."
)


def _trim(text: str, max_chars: int) -> str:
    return text[:max_chars] if len(text) > max_chars else text


def build_prompt(
    change_summary: str,
    change_body: str,
    retrieved_sections: dict[str, list[str]],
    business_justification: str = "",
) -> str:
    """Step 5: build the LLM prompt from the change request + retrieved sections."""
    context_blocks = []
    for section, examples in retrieved_sections.items():
        if not examples:
            continue
        joined = "\n---\n".join(examples)
        context_blocks.append(f"### {section.replace('_', ' ').title()} (historical examples)\n{joined}")

    context = _trim("\n\n".join(context_blocks), MAX_CONTEXT_CHARS)

    business_justification_block = (
        f"\nBusiness Justification (provided by requester): {business_justification.strip()}\n"
        if business_justification.strip()
        else ""
    )

    return f"""## RETRIEVED HISTORICAL MOP SECTIONS:
{context}

## CHANGE REQUEST:
Change Summary: {change_summary.strip()}

{change_body.strip()}
{business_justification_block}
## INSTRUCTIONS:
Use the historical sections above as STYLE AND STRUCTURE REFERENCES ONLY.

Grounding rules (strict):
1. Never copy concrete identifiers out of the historical examples. That includes hostnames,
   IP addresses, subnets, prefix-list names, route-map names, ACL names, interface names,
   VLAN IDs, site codes, URLs and CRQ numbers. Those belong to unrelated changes and are
   wrong for this one.
2. Only use identifiers that appear verbatim in the CHANGE REQUEST above.
3. If a step needs an identifier the change request does not provide, emit a placeholder in
   angle brackets (for example <PREFIX_LIST_NAME> or <DEVICE_HOSTNAME>) and state in that
   same step that the value must be confirmed before execution.
4. Never place an invented or borrowed value in the backout plan; a wrong rollback value is
   more dangerous than a missing one.
5. Describe commands generically when the exact syntax is not derivable from the request.

Return a single JSON object with exactly these keys:
{{
  "description": "...",
  "business_justification": "...",
  "risk_assessment": "...",
  "pre_checks": ["...", "..."],
  "implementation_steps": ["...", "..."],
  "backout_plan": ["...", "..."],
  "validation_plan": ["...", "..."]
}}

For "business_justification": rewrite the requester-provided business justification above (if any) into a clear,
professional paragraph explaining why the change is needed; if none was provided, infer a concise justification
from the change summary and body instead of leaving it empty.
"""


class IpcentreMopGenerator:
    """Generate MOP content JSON using Databricks LLM (Step 5)."""

    def __init__(self, token: str | None = None):
        resolved_token = token or DATABRICKS_TOKEN
        if not resolved_token:
            raise ValueError("Databricks token is not configured")
        self.client = WorkspaceClient(config=Config(host=DATABRICKS_HOST, token=resolved_token))

    def generate(
        self,
        change_summary: str,
        change_body: str,
        retrieved_sections: dict[str, list[str]],
        business_justification: str = "",
    ) -> dict:
        prompt = build_prompt(change_summary, change_body, retrieved_sections, business_justification)
        response = self.client.serving_endpoints.query(
            name=LLM_MODEL,
            messages=[
                ChatMessage(role=ChatMessageRole.SYSTEM, content=SYSTEM_MSG),
                ChatMessage(role=ChatMessageRole.USER, content=prompt),
            ],
            temperature=0.2,
        )
        raw_content = response.choices[0].message.content if response.choices else "{}"
        return _parse_json_response(raw_content)


def _parse_json_response(raw_content: str) -> dict:
    text = raw_content.strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.MULTILINE)
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        parsed = json.loads(match.group(0)) if match else {}

    return {
        field: parsed.get(field, "" if field in ("description", "business_justification", "risk_assessment") else [])
        for field in GENERATED_FIELDS
    }


def validate_generated_mop(change_summary: str, change_body: str, generated: dict) -> dict:
    """Step 6: validate generated content and flag missing information."""
    missing = []

    for field in ("description", "risk_assessment"):
        if not str(generated.get(field, "")).strip():
            missing.append(f"Missing {field.replace('_', ' ').title()}")

    for field in ("pre_checks", "implementation_steps", "backout_plan", "validation_plan"):
        if not generated.get(field):
            missing.append(f"Missing {field.replace('_', ' ').title()}")

    combined_request = f"{change_summary}\n{change_body}"
    if not re.search(r"CHG\d+|CRQ\d+", combined_request, re.IGNORECASE):
        missing.append("Missing CRQ Number")
    if not re.search(r"\d{4}-\d{2}-\d{2}|maintenance window|scheduled", combined_request, re.IGNORECASE):
        missing.append("Missing Maintenance Window")
    if not re.search(r"device|switch|firewall|router|server|circuit", combined_request, re.IGNORECASE):
        missing.append("Missing Device List")

    return {
        "is_valid": not missing,
        "missing": missing,
    }
