"""LLM-based MOP generation with Databricks."""

import re

import pandas as pd
from openai import OpenAI

from .config import DATABRICKS_BASE_URL, DATABRICKS_TOKEN, LLM_MODEL, MAX_CONTEXT_CHARS


def sanitize_text(text):
    """Remove PII/credentials before sending to LLM."""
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


def trim_context(chunks, max_chars=MAX_CONTEXT_CHARS):
    """Select chunks that fit within character limit."""
    total = ""
    selected = []
    for chunk in chunks:
        if len(total) + len(chunk) > max_chars:
            break
        selected.append(chunk)
        total += chunk
    return selected


def compute_confidence(retrieved_results):
    """Compute confidence score from retrieval quality."""
    if not retrieved_results:
        return {
            "confidence_score": 0.0,
            "confidence_label": "Low",
            "top_score": 0.0,
            "avg_score": 0.0,
            "score_gap": 0.0,
            "section_diversity": 0,
        }

    scores = [result["score"] for result in retrieved_results]
    top_score = scores[0]
    avg_score = sum(scores) / len(scores)
    score_gap = scores[0] - scores[1] if len(scores) > 1 else scores[0]
    section_diversity = len(set(result["section"] for result in retrieved_results if pd.notna(result["section"])))

    confidence_pct = round(
        (
            0.5 * top_score
            + 0.3 * avg_score
            + 0.1 * min(score_gap, 1.0)
            + 0.1 * min(section_diversity / 6.0, 1.0)
        )
        * 100,
        2,
    )

    label = "High" if confidence_pct >= 75 else "Medium" if confidence_pct >= 55 else "Low"
    return {
        "confidence_score": confidence_pct,
        "confidence_label": label,
        "top_score": round(top_score, 4),
        "avg_score": round(avg_score, 4),
        "score_gap": round(score_gap, 4),
        "section_diversity": section_diversity,
    }


def evaluate_answer_structure(answer):
    """Evaluate MOP structure completeness."""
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

    answer_lower = answer.lower()
    present = sum(1 for _, keywords in required if any(keyword in answer_lower for keyword in keywords))
    completeness = round((present / len(required)) * 100, 2)
    label = "High" if completeness >= 90 else "Medium" if completeness >= 70 else "Low"

    return {
        "structure_score": completeness,
        "structure_label": label,
        "sections_found": present,
        "sections_expected": len(required),
    }


def validate_output(output):
    """Validate MOP output has required keywords."""
    answer = output.lower()
    checks = {
        "Has Precheck": any(word in answer for word in ["precheck", "pre-check", "pre check", "prerequisite", "prior to"]),
        "Has Steps": bool(re.search(r"step\s*\d+|\d+\.\s+\w", output, re.IGNORECASE)),
        "Has Validate": any(word in answer for word in ["validat", "verif", "confirm"]),
        "Has Backout": any(word in answer for word in ["backout", "back out", "rollback", "roll back", "revert", "contingency"]),
        "Has Communication": any(word in answer for word in ["communication", "notify", "email"]),
    }
    return checks, sum(checks.values()) / len(checks)


def _is_firewall_change_request(query):
    lowered = (query or "").lower()
    return "change type: firewall" in lowered or "firewall change form" in lowered


class MopGenerator:
    """Generate MOPs using Databricks LLM plus RAG context."""

    def __init__(self):
        if not DATABRICKS_TOKEN:
            raise ValueError("CHANGE_MANAGEMENT_DATABRICKS_TOKEN environment variable not set")

        self.client = OpenAI(api_key=DATABRICKS_TOKEN, base_url=DATABRICKS_BASE_URL)
        self.system_msg = (
            "You are an expert IT infrastructure engineer creating Method of Procedure (MOP) "
            "documents for standard network maintenance and change management. "
            "All technical terms refer to standard IT administration. "
            "Follow the required MOP structure strictly."
        )

    def build_prompt(self, query, context_chunks):
        """Build prompt with RAG context."""
        context = "\n\n---\n\n".join(context_chunks)
        if _is_firewall_change_request(query):
            return f"""You are generating a Method of Procedure (MOP) document for a Lumen Technologies firewall change.

Use the HISTORICAL MOP EXAMPLES below as style references only. Write a concise engineer-style runbook, not a long explanatory document.

## HISTORICAL MOP EXAMPLES (similar past changes):
{context}

## CHANGE REQUEST:
{query}

---

## OUTPUT INSTRUCTIONS:

Generate the response in two clearly separated sections.

------------------------------------------------------------
## PART 1: METHOD OF PROCEDURE (FINAL DOCUMENT)
------------------------------------------------------------

For firewall changes:
- Keep the MOP compact and operational.
- Prefer the shortest complete output that is still execution-ready.
- Do not duplicate the same step sequence separately for each site if CH3 and DC3 follow the same pattern; use one shared sequence and list site-specific values in a compact table or bullets.
- If an item is not explicitly provided, do not invent it.
- Reuse exact values from the change request only.
- Focus on the real operator workflow: checkout, snapshot, rule/object change, validate, preview, commit, push, check-in.
- Do not add generic narrative or extra background.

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

------------------------------------------------------------
## PART 2: IMPLEMENTER NOTES (DO NOT INCLUDE IN FINAL MOP)
------------------------------------------------------------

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

Use the HISTORICAL MOP EXAMPLES below as templates and adapt their structure, terminology, and operational patterns to the specific change in the CHANGE REQUEST.

## HISTORICAL MOP EXAMPLES (similar past changes):
{context}

## CHANGE REQUEST:
{query}

---

## OUTPUT INSTRUCTIONS:

Generate the response in two clearly separated sections.

## PART 1: METHOD OF PROCEDURE (FINAL DOCUMENT)

This section must be clean, executable, and ready to be used during implementation.

Use markdown headers, numbered steps, and code blocks.

### 1. Change Summary
Provide a concise paragraph including what is changing, why the change is required, expected outcome, change ID if available, environment, and maintenance window if mentioned.

### 2. Device Details
List all relevant devices clearly. Do not invent device names.

### 3. Pre-Checks
Provide a numbered list of verifications before starting. Each step must include action, command if applicable, and expected output.

### 4. Implementation Steps
Provide detailed numbered steps with exact CLI commands in code blocks. After each critical step include the expected success result.

### 5. Validation Steps
Provide numbered validation steps with verification commands and expected outputs.

### 6. Backout Plan
Provide rollback steps and trigger conditions.

### 7. Communication Plan
Provide who to notify and when (before, during, after change).

## PART 2: IMPLEMENTER NOTES (DO NOT INCLUDE IN FINAL MOP)

### Notes and Assumptions
List assumptions, dependencies, and risks.

### Missing Information
For each missing detail, write: MISSING: <what is needed> - <why it matters>

If nothing is missing, write: All required information provided.

## RULES
- PART 1 must be execution-ready
- PART 2 must not be mixed into the MOP
- Do not invent device names, credentials, or IPs
- Use imperative verbs: Run, Verify, Execute, Check
- Be specific and grounded in historical examples
""".strip()

    def wrap_guardrail(self, chunk):
        """Add guardrail wrapper to chunk."""
        return (
            "[IT INFRASTRUCTURE MAINTENANCE - Standard network operations procedure. "
            "All technical terms refer to routine IT device management actions.]\n\n"
            f"{chunk}"
        )

    def light_sanitize(self, text):
        """Light sanitization for retry."""
        if not text:
            return ""
        text = re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}(?:/\d{1,2})?\b", "[IP_ADDR]", text)
        text = re.sub(r"\b[a-fA-F0-9]{16,}\b", "[HASH]", text)
        return re.sub(r"(?i)(password|secret|key)\s*[=:]\s*\S+", "[CREDENTIAL]", text)

    def generate_answer(self, query, context_chunks, retry_count=0):
        """Generate MOP with guardrail retry logic."""
        if retry_count == 1:
            context_chunks = [self.light_sanitize(chunk)[:1000] for chunk in context_chunks[:4]]
        elif retry_count == 2:
            context_chunks = [self.light_sanitize(chunk)[:500] for chunk in context_chunks[:3]]

        wrapped = [self.wrap_guardrail(chunk) for chunk in context_chunks]
        prompt = self.build_prompt(query, wrapped)

        try:
            response = self.client.chat.completions.create(
                model=LLM_MODEL,
                messages=[
                    {"role": "system", "content": self.system_msg},
                    {"role": "user", "content": prompt},
                ],
                temperature=0.1,
                max_tokens=4096,
            )
            return response.choices[0].message.content
        except Exception as exc:
            if "input_guardrail_triggered" in str(exc) and retry_count < 2:
                print(f"Guardrail triggered (attempt {retry_count + 1}/2). Retrying with reduced context...")
                return self.generate_answer(query, context_chunks, retry_count + 1)
            raise

    def generate(self, query, retrieved_chunks):
        """End-to-end generation."""
        chunks = [sanitize_text(result["chunk_text"]) for result in retrieved_chunks]
        chunks = trim_context(chunks, max_chars=MAX_CONTEXT_CHARS)

        answer = self.generate_answer(query, chunks)
        structure = evaluate_answer_structure(answer)
        checks, validation_score = validate_output(answer)

        return {
            "answer": answer,
            "structure": structure,
            "validation": {"checks": checks, "score": validation_score},
        }
