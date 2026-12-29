from __future__ import annotations

from dataclasses import dataclass
import logging
import re
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

from .embeddings import compute_embeddings, l2_distance_to_similarity, search_faiss_index

from . import config
from . import vector_search
from .config import DEFAULT_MODEL_PATH
from .data import clean_text

logger = logging.getLogger("workflow_recommender.retrieval")

# ---------------------------------------------------------------------------
# Reference matrix cache — vectorizer.transform(reference_texts) is expensive
# when the corpus is large. We cache the sparse matrix and invalidate it only
# when the model bundle object itself changes (checked by id()).
# ---------------------------------------------------------------------------
_ref_vec_cache: dict = {"matrix": None, "bundle_id": None}


@dataclass
class Recommendation:
    workflow: str
    confidence: float


@dataclass
class SimilarCase:
    workflow: str
    similarity: float
    text: str
    record: Dict[str, Any] | None = None
    # Backend that actually produced this result: "databricks" / "faiss" / "tfidf".
    source: str = ""


_KEY_SANITIZE_RE = re.compile(r"[^a-z0-9]+")

# Advanced-search filter key -> candidate normalized record field names it may match.
_FILTER_RECORD_FIELD_CANDIDATES: Dict[str, List[str]] = {
    "assigned_group": ["assignedgroup", "assignmentgroup", "supportgroupname", "assignedsupportorganization", "ipradardepartment"],
    "ci": ["ci", "hpdci", "configurationitem", "deviceid"],
    "customer_organization": ["customerorganization", "company", "customername", "ipradarclient"],
}

# When advanced-search filters are active, rank a wider window of the corpus
# before filtering, so filtering doesn't discard true matches ranked outside top_n.
_FILTER_SEARCH_WINDOW = 500


def _normalize_key(key: str) -> str:
    return _KEY_SANITIZE_RE.sub("", key.lower())


def _normalized_mapping(data: Dict[str, Any]) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for key, value in data.items():
        norm = _normalize_key(str(key))
        if norm and norm not in out:
            out[norm] = str(value or "")
    return out


def _record_matches_filters(record: Dict[str, Any] | None, filters: Dict[str, List[str]]) -> bool:
    """True if the record satisfies every provided advanced-search filter.

    Each filter key maps to a list of acceptable values (OR'd together); all
    provided filter keys must be satisfied (AND'd) for the record to match.
    """
    active_filters = {k: v for k, v in (filters or {}).items() if v}
    if not active_filters:
        return True
    if not record:
        return False

    rmap = _normalized_mapping(record)
    for filter_key, accepted_values in active_filters.items():
        accepted = {v.strip().lower() for v in accepted_values if v and v.strip()}
        if not accepted:
            continue
        candidates = _FILTER_RECORD_FIELD_CANDIDATES.get(filter_key, [_normalize_key(filter_key)])
        record_value = ""
        for cand in candidates:
            if cand in rmap and rmap[cand].strip():
                record_value = rmap[cand].strip().lower()
                break
        if record_value not in accepted:
            return False
    return True


def _candidate_keys_for_column(column_name: str) -> List[str]:
    norm = _normalize_key(column_name)
    candidates = [norm]

    if "summary" in norm or "shortdescription" in norm:
        candidates.extend(["summary", "shortdescription", "detaileddescription", "description"])
    if "detaileddescription" in norm or norm == "description":
        candidates.extend(["detaileddescription", "description", "summary", "shortdescription"])
    if "incident" in norm:
        candidates.extend(["incidentnumber", "incidentid"])
    if "priority" in norm:
        candidates.append("priority")
    if "status" in norm:
        candidates.append("status")
    if "servicetype" in norm:
        candidates.append("servicetype")
    if "worklogtype" in norm:
        candidates.append("worklogtype")
    if norm == "ipradardescription":
        candidates.extend(["description", "summary", "shortdescription", "searchtext"])
    if norm == "logentry":
        candidates.append("detaileddescription")

    # De-duplicate while preserving order
    return list(dict.fromkeys(candidates))


def _extract_values(data: Dict[str, Any], text_columns: List[str]) -> List[str]:
    mapping = _normalized_mapping(data)
    values: List[str] = []
    for col in text_columns:
        value = ""
        for cand in _candidate_keys_for_column(col):
            if cand in mapping and mapping[cand].strip():
                value = mapping[cand]
                break
        values.append(value)
    return values


def _find_reference_by_incident(
    ticket: Dict[str, Any],
    reference_records: List[Dict[str, Any]] | None,
) -> Dict[str, Any] | None:
    if not reference_records:
        return None

    tmap = _normalized_mapping(ticket)
    incident = (
        tmap.get("incidentnumber")
        or tmap.get("incidentid")
        or tmap.get("incident")
        or tmap.get("ipimid")
        or tmap.get("ipradarid")
    )
    if not incident:
        return None

    lookup = incident.strip().lower()
    for rec in reference_records:
        rmap = _normalized_mapping(rec)
        candidates = [rmap.get(key, "") for key in ("incidentnumber", "incidentid", "incident", "ipimid", "ipradarid")]
        if any(candidate.strip().lower() == lookup for candidate in candidates if candidate):
            return rec
    return None


def detect_input_type(
    ticket: Dict[str, Any],
    text_columns: List[str] | None = None,
    reference_records: List[Dict[str, Any]] | None = None,
) -> str:
    """Determine which input field drove the search.

    Returns one of: ``"incident_number"``, ``"summary"``,
    ``"detailed_description"``, ``"description"``, ``"text_columns"``,
    or ``"unknown"``.
    """
    tmap = _normalized_mapping(ticket)

    # 1. Check if the ticket matches a reference record by incident number.
    incident = (
        tmap.get("incidentnumber")
        or tmap.get("incidentid")
        or tmap.get("incident")
    )

    # If the *only* usable field is an incident identifier, report that.
    non_incident_keys = {
        "summary", "shortdescription", "detaileddescription", "description",
    }
    has_text = any(tmap.get(k, "").strip() for k in non_incident_keys)

    if text_columns:
        values = _extract_values(ticket, text_columns)
        has_text = has_text or any(v.strip() for v in values)

    if not has_text:
        if incident and incident.strip():
            return "incident_number"
        return "unknown"

    # 2. Detect which primary text field is present.
    if tmap.get("summary", "").strip() or tmap.get("shortdescription", "").strip():
        return "summary"
    if tmap.get("detaileddescription", "").strip():
        return "detailed_description"
    if tmap.get("description", "").strip():
        return "description"

    # 3. If text_columns matched something, report generically.
    if text_columns:
        values = _extract_values(ticket, text_columns)
        if any(v.strip() for v in values):
            return "text_columns"

    return "unknown"


def _compose_text(
    ticket: Dict[str, Any],
    text_columns: List[str],
    reference_records: List[Dict[str, Any]] | None = None,
) -> str:
    values = _extract_values(ticket, text_columns)
    if not any(v.strip() for v in values):
        ref = _find_reference_by_incident(ticket, reference_records)
        if ref:
            values = _extract_values(ref, text_columns)

    if not any(v.strip() for v in values):
        # Incident identifiers are deliberately excluded: classifying the ID string itself
        # yields a meaningless prediction, so an unresolved ID-only ticket must be rejected.
        fallback_keys = ["summary", "shortdescription", "detaileddescription", "description"]
        tmap = _normalized_mapping(ticket)
        values = [tmap.get(k, "") for k in fallback_keys if tmap.get(k, "").strip()]

    composed = " ".join(values).strip()
    return clean_text(composed)


def load_model(model_path: str = str(DEFAULT_MODEL_PATH)):
    return joblib.load(model_path)


def recommend(
    ticket: Dict[str, str],
    model_bundle,
    top_k: int = 3,
) -> Tuple[str, List[Recommendation]]:
    model = model_bundle["model"]
    text_columns = model_bundle["text_columns"]
    reference_records = model_bundle.get("reference_records")

    composed = _compose_text(ticket, text_columns, reference_records)
    if not composed:
        raise ValueError(
            "Ticket payload has no usable text across configured columns. Provide a summary or "
            "description, or use GET /incident-management/incident/{incident_number}/recommend."
        )

    probs = model.predict_proba([composed])[0]
    classes = model.classes_
    pairs = sorted(zip(classes, probs), key=lambda x: x[1], reverse=True)

    top = [Recommendation(workflow=str(lbl), confidence=float(score)) for lbl, score in pairs[:top_k]]
    best = top[0].workflow
    return best, top


def find_similar_cases(
    ticket: Dict[str, str],
    model_bundle,
    top_n: int = 5,
    retrieval_mode: str = "auto",
    filters: Dict[str, List[str]] | None = None,
    source: str = "Remedy",
) -> List[SimilarCase]:
    """Retrieve the most similar historical cases.

    ``filters`` narrows results by structured record attributes (e.g. advanced
    search: assigned_group / ci / customer_organization) alongside the primary
    text-based similarity search. All provided filter keys must match (AND'd);
    each filter's values are OR'd. Records failing the filter are excluded
    entirely, never merely down-ranked.
    """
    model = model_bundle["model"]
    text_columns = model_bundle["text_columns"]
    reference_texts = model_bundle.get("reference_texts")
    reference_labels = model_bundle.get("reference_labels")
    reference_records = model_bundle.get("reference_records")

    composed = _compose_text(ticket, text_columns, reference_records)
    if not composed:
        return []

    top_n = max(1, top_n)
    has_filters = bool(filters) and any(v for v in filters.values())
    # Rank a wider window first so post-filtering doesn't discard true matches
    # that were ranked outside the requested top_n before filtering.
    retrieval_mode = str(retrieval_mode).strip().lower() or "auto"
    if retrieval_mode not in {"auto", "faiss", "tfidf", "databricks"}:
        raise ValueError("retrieval_mode must be one of: auto, faiss, tfidf, databricks")

    local_enabled = config.LOCAL_VECTOR_SEARCH_ENABLED
    if retrieval_mode in {"faiss", "tfidf"} and not local_enabled:
        raise ValueError(
            f"retrieval_mode '{retrieval_mode}' requires local vector search, which is disabled "
            "(LOCAL_VECTOR_SEARCH_ENABLED=false). Use 'auto' or 'databricks'."
        )

    configured = config.USE_DATABRICKS_VECTOR_SEARCH and vector_search.is_configured(source)
    if retrieval_mode == "databricks" and not configured:
        raise ValueError(f"Databricks Vector Search is not enabled/configured for {source}.")
    if not configured and not local_enabled:
        raise ValueError(
            f"Databricks Vector Search is not enabled/configured for {source} and local vector search is disabled."
        )
    use_databricks = (
        retrieval_mode in {"auto", "databricks"}
        and configured
    )
    if use_databricks:
        try:
            settings = vector_search.index_settings(source)
            filter_columns = {
                "assigned_group": settings["workflow_column"],
                "customer_organization": "company",
                "ci": "ci",
            }
            remote_filters = {}
            for key, values in (filters or {}).items():
                accepted = [value.strip() for value in values if value and value.strip()]
                if not accepted:
                    continue
                column = filter_columns.get(key, key)
                if column not in settings["columns"]:
                    raise ValueError(f"Filter {key} is not available in the {source} index.")
                remote_filters[column] = accepted
            rows = vector_search.query_similar_rows(composed, top_n, source=source, filters=remote_filters)
            logger.warning(
                "retrieval_backend=databricks source=%s endpoint=%s index=%s rows_returned=%d",
                source,
                settings["endpoint"],
                settings["index"],
                len(rows),
            )
            results = [
                SimilarCase(
                    workflow=str(row.get(settings["workflow_column"], "")),
                    similarity=float(row.get("_score", 0.0)),
                    text=str(row.get(settings["text_column"], "")),
                    record={k: v for k, v in row.items() if k != "_score"},
                    source="databricks",
                )
                for row in rows
            ]
            # In "auto" mode with local search enabled, fall through to FAISS/TF-IDF if
            # the index hasn't synced any matching rows yet (it backfills incrementally).
            if results or retrieval_mode == "databricks" or not local_enabled:
                return results[:top_n]
        except Exception as exc:
            logger.warning("retrieval_backend=databricks failed: %s", exc, exc_info=True)
            if retrieval_mode == "databricks" or not local_enabled:
                raise ValueError(f"Databricks Vector Search retrieval failed: {exc}") from exc

    if not reference_texts or not reference_labels:
        return []
    top_n = min(top_n, len(reference_texts))
    search_n = min(len(reference_texts), max(top_n, _FILTER_SEARCH_WINDOW)) if has_filters else top_n
    faiss_index = model_bundle.get("faiss_index")
    use_faiss = retrieval_mode in {"auto", "faiss"}
    if use_faiss and faiss_index is not None:
        try:
            query_embedding = compute_embeddings([composed])
            indices, distances = search_faiss_index(faiss_index, query_embedding[0], search_n)
            similarities = [l2_distance_to_similarity(d) for d in distances]

            results = [
                SimilarCase(
                    workflow=str(reference_labels[i]),
                    similarity=float(similarities[j]),
                    text=str(reference_texts[i]),
                    record=reference_records[i] if reference_records and i < len(reference_records) else None,
                    source="faiss",
                )
                for j, i in enumerate(indices)
            ]
            if has_filters:
                results = [r for r in results if _record_matches_filters(r.record, filters)]
            logger.warning("retrieval_backend=faiss rows_returned=%d", len(results))
            return results[:top_n]
        except Exception as exc:
            logger.warning("retrieval_backend=faiss failed: %s", exc, exc_info=True)
            if retrieval_mode == "faiss":
                raise ValueError(f"FAISS retrieval failed: {exc}") from exc

    vectorizer = model.named_steps["tfidf"]
    query_vec = vectorizer.transform([composed])

    # Reuse cached reference matrix if the bundle hasn't changed.
    bundle_id = id(model_bundle)
    if _ref_vec_cache["bundle_id"] != bundle_id or _ref_vec_cache["matrix"] is None:
        _ref_vec_cache["matrix"] = vectorizer.transform(reference_texts)
        _ref_vec_cache["bundle_id"] = bundle_id
    ref_vec = _ref_vec_cache["matrix"]

    sims = cosine_similarity(query_vec, ref_vec)[0]

    idx = np.argsort(sims)[-search_n:][::-1]

    results = [
        SimilarCase(
            workflow=str(reference_labels[i]),
            similarity=float(sims[i]),
            text=str(reference_texts[i]),
            record=reference_records[i] if reference_records and i < len(reference_records) else None,
            source="tfidf",
        )
        for i in idx
    ]
    if has_filters:
        results = [r for r in results if _record_matches_filters(r.record, filters)]
    logger.warning("retrieval_backend=tfidf rows_returned=%d", len(results))
    return results[:top_n]
