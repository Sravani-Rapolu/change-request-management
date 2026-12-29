"""Classify whether an incident belongs to Remedy (HPD) or IPCenter.

Two classification paths are supported:

- By incident number: checks it against historical records already loaded in
  each trained model bundle (exact match = high confidence), falling back to a
  naming-convention heuristic when the number isn't present in either reference
  dataset: Remedy incident numbers look like "INC000005423710", while IPCenter
  identifiers (IPim_ID / IPradar_ID) are plain digits with no prefix.
- By free text (summary / detailed description): embeds the text and compares
  its best similarity against each model's historical corpus; the source with
  the stronger match wins, with confidence reflecting how dominant that match
  was relative to the other source.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Literal

from sklearn.metrics.pairwise import cosine_similarity

from . import config
from .data import clean_text
from .embeddings import compute_embeddings, l2_distance_to_similarity, search_faiss_index

logger = logging.getLogger("workflow_recommender.classify_source")

SourceLabel = Literal["Remedy", "IPCenter", "Unknown"]
ClassificationMethod = Literal["reference_lookup", "pattern", "text_similarity", "unknown"]

_REMEDY_PATTERN = re.compile(r"^INC\d+$", re.IGNORECASE)
_NUMERIC_PATTERN = re.compile(r"^\d+$")

# Record field names (normalized) that hold the incident identifier in each source.
_REMEDY_ID_FIELDS = {"incidentnumber", "incidentid"}
_IPCENTER_ID_FIELDS = {"ipimid", "ipradarid"}

_KEY_SANITIZE_RE = re.compile(r"[^a-z0-9]+")


class _QueryEmbeddingCache:
    def __init__(self, text: str):
        self._text = text
        self._attempted = False
        self._embedding = None

    def get(self):
        if not self._attempted:
            self._attempted = True
            try:
                self._embedding = compute_embeddings([self._text])
            except Exception as exc:
                logger.warning("query embedding failed; using TF-IDF fallback: %s", exc, exc_info=True)
        return self._embedding


def _normalize_key(key: str) -> str:
    return _KEY_SANITIZE_RE.sub("", key.lower())


def _matches_incident(record: Dict[str, Any], incident_number: str, id_fields: set) -> bool:
    lookup = incident_number.strip().lower()
    for key, value in record.items():
        if _normalize_key(str(key)) in id_fields and str(value).strip().lower() == lookup:
            return True
    return False


def _find_reference_record(
    incident_number: str,
    reference_records: List[Dict[str, Any]] | None,
    id_fields: set,
) -> Dict[str, Any] | None:
    if not reference_records:
        return None
    for rec in reference_records:
        if _matches_incident(rec, incident_number, id_fields):
            return rec
    return None


def _found_in_reference_records(
    incident_number: str,
    reference_records: List[Dict[str, Any]] | None,
    id_fields: set,
) -> bool:
    return _find_reference_record(incident_number, reference_records, id_fields) is not None


def find_ipcenter_reference_record(
    incident_number: str,
    ipcenter_reference_records: List[Dict[str, Any]] | None,
) -> Dict[str, Any] | None:
    """Look up an IPCenter historical record by IPim_ID/IPradar_ID.

    Used by callers that need the full record (not just a classification), e.g.
    ``GET /incident/{incident_number}/recommend``, since IPCenter has no live
    lookup API yet.
    """
    return _find_reference_record(incident_number, ipcenter_reference_records, _IPCENTER_ID_FIELDS)


@dataclass
class SourceClassification:
    input_value: str
    source: SourceLabel
    confidence: float
    method: ClassificationMethod
    verified: bool
    similarity_scores: Dict[str, float] | None = None


def classify_incident_source(
    incident_number: str,
    remedy_reference_records: List[Dict[str, Any]] | None = None,
    ipcenter_reference_records: List[Dict[str, Any]] | None = None,
    remedy_exists_fn: Callable[[str], bool] | None = None,
    ipcenter_exists_fn: Callable[[str], bool] | None = None,
) -> SourceClassification:
    """``remedy_exists_fn``, when provided, is an exact-match lookup against the
    real-time Remedy Databricks Vector Search index (checked before the local
    ``remedy_reference_records``, which stay as a fallback since the index may
    still be backfilling).
    """
    incident_number = (incident_number or "").strip()
    if not incident_number:
        raise ValueError("incident_number is required")

    if ipcenter_exists_fn is not None:
        try:
            if ipcenter_exists_fn(incident_number):
                return SourceClassification(incident_number, "IPCenter", 1.0, "reference_lookup", True)
        except Exception as exc:
            logger.warning("ipcenter_databricks_lookup failed incident_number=%s: %s", incident_number, exc)

    # Exact matches against known historical IDs are the most reliable signal.
    if _found_in_reference_records(incident_number, ipcenter_reference_records, _IPCENTER_ID_FIELDS):
        return SourceClassification(incident_number, "IPCenter", 1.0, "reference_lookup", True)

    if remedy_exists_fn is not None:
        try:
            found = remedy_exists_fn(incident_number)
            logger.warning("remedy_databricks_lookup incident_number=%s found=%s", incident_number, found)
            if found:
                return SourceClassification(incident_number, "Remedy", 1.0, "reference_lookup", True)
        except Exception as exc:
            logger.warning("remedy_databricks_lookup failed incident_number=%s: %s", incident_number, exc)
            # Fall through to the local reference records / pattern heuristics below.

    if _found_in_reference_records(incident_number, remedy_reference_records, _REMEDY_ID_FIELDS):
        return SourceClassification(incident_number, "Remedy", 1.0, "reference_lookup", True)

    # Fall back to the naming convention when the number isn't in either dataset.
    if _REMEDY_PATTERN.match(incident_number):
        return SourceClassification(incident_number, "Remedy", 0.8, "pattern", False)
    if _NUMERIC_PATTERN.match(incident_number):
        return SourceClassification(incident_number, "IPCenter", 0.6, "pattern", False)

    return SourceClassification(incident_number, "Unknown", 0.0, "unknown", False)


def _best_corpus_similarity(
    text: str,
    model_bundle: Dict[str, Any] | None,
    query_embedding: Callable[[], Any | None] | None = None,
) -> float:
    """Highest similarity between `text` and a model bundle's historical corpus.

    Uses the bundle's FAISS index when available (fast, semantic); falls back
    to TF-IDF cosine similarity against the same vectorizer used for training.
    """
    if not model_bundle or not config.LOCAL_VECTOR_SEARCH_ENABLED:
        return 0.0

    reference_texts = model_bundle.get("reference_texts")
    if not reference_texts:
        return 0.0

    faiss_index = model_bundle.get("faiss_index")
    if faiss_index is not None:
        try:
            query_vectors = query_embedding() if query_embedding else compute_embeddings([text])
            if query_vectors is None:
                raise ValueError("Query embedding is unavailable.")
            _, distances = search_faiss_index(faiss_index, query_vectors[0], 1)
            return l2_distance_to_similarity(distances[0])
        except Exception as exc:
            logger.warning("faiss_corpus_similarity failed, falling back to TF-IDF: %s", exc, exc_info=True)

    try:
        vectorizer = model_bundle["model"].named_steps["tfidf"]
    except (KeyError, AttributeError, TypeError):
        return 0.0

    query_vec = vectorizer.transform([text])
    ref_vec = model_bundle.get("_source_tfidf_reference_vectors")
    if ref_vec is None:
        ref_vec = vectorizer.transform(reference_texts)
        model_bundle["_source_tfidf_reference_vectors"] = ref_vec
    sims = cosine_similarity(query_vec, ref_vec)[0]
    return float(sims.max()) if len(sims) else 0.0


# Per-bundle cache of {field: (raw_texts, embeddings)}, keyed by bundle identity so it's
# invalidated automatically whenever _get_model_bundle() swaps in a reloaded bundle.
_raw_field_cache: dict[int, tuple[str, List[str], Any]] = {}


def _raw_field_values(model_bundle: Dict[str, Any], field: str) -> List[str]:
    """Deduplicated, cleaned values of a single raw record field (e.g. IPradar_Description)."""
    target = _normalize_key(field)
    texts: List[str] = []
    for record in model_bundle.get("reference_records") or []:
        for key, value in record.items():
            if _normalize_key(str(key)) == target:
                cleaned = clean_text(str(value))
                if cleaned:
                    texts.append(cleaned)
                break
    return list(dict.fromkeys(texts))


def _best_raw_field_similarity(
    text: str,
    model_bundle: Dict[str, Any] | None,
    field: str,
    query_embedding: Callable[[], Any | None] | None = None,
) -> float:
    """Semantic similarity against one raw record field's values only.

    Bypasses the multi-column, work-log-aggregated training corpus (``reference_texts``)
    so unrelated log/handover noise concatenated in during training doesn't dilute the
    match against a short alert-style field like ``IPradar_Description``.
    """
    if not model_bundle or not config.LOCAL_VECTOR_SEARCH_ENABLED:
        return 0.0

    cache_key = id(model_bundle)
    cached = _raw_field_cache.get(cache_key)
    if cached is not None and cached[0] == field:
        raw_texts, embeddings = cached[1], cached[2]
    else:
        raw_texts = _raw_field_values(model_bundle, field)
        if not raw_texts:
            return 0.0
        try:
            embeddings = compute_embeddings(raw_texts)
        except Exception as exc:
            logger.warning("embedding computation failed for field='%s': %s", field, exc, exc_info=True)
            return 0.0
        _raw_field_cache[cache_key] = (field, raw_texts, embeddings)

    if embeddings is None or len(raw_texts) == 0:
        return 0.0

    try:
        query_vectors = query_embedding() if query_embedding else compute_embeddings([text])
        if query_vectors is None:
            return 0.0
    except Exception as exc:
        logger.warning("query embedding computation failed for field='%s': %s", field, exc, exc_info=True)
        return 0.0

    sims = cosine_similarity(query_vectors, embeddings)[0]
    return float(sims.max()) if len(sims) else 0.0


def _ipcenter_text_similarity(
    text: str,
    ipcenter_bundle: Dict[str, Any] | None,
    query_embedding: Callable[[], Any | None] | None = None,
) -> float:
    """IPCenter side of text-based source classification.

    Prefers the raw ``IPradar_Description`` field (clean alert text); falls back to the
    aggregated training corpus if that field isn't available in the bundle's records.
    """
    score = _best_raw_field_similarity(
        text, ipcenter_bundle, "IPradar_Description", query_embedding
    )
    if score > 0.0:
        return score
    return _best_corpus_similarity(text, ipcenter_bundle, query_embedding)


def classify_source_by_text(
    text: str,
    remedy_bundle: Dict[str, Any] | None = None,
    ipcenter_bundle: Dict[str, Any] | None = None,
    remedy_score_fn: Callable[[str], float] | None = None,
    ipcenter_score_fn: Callable[[str], float] | None = None,
) -> SourceClassification:
    """Classify Remedy vs. IPCenter from free text (e.g. summary/detailed description).

    ``remedy_score_fn``, when provided, scores the Remedy side via the real-time
    Databricks Vector Search index instead of the local ``remedy_bundle``
    corpus. ``ipcenter_score_fn`` provides the corresponding IPCenter score.
    If either remote query fails when both are configured, both sources fall
    back locally rather than mixing remote and local embedding scores.

    Confidence is the winning source's similarity share relative to the other
    source's best match (0.5 = a dead heat, 1.0 = only one source matched at all).
    """
    cleaned = clean_text((text or "").strip())
    if not cleaned:
        raise ValueError("text is required")
    query_embedding = _QueryEmbeddingCache(cleaned)
    remote_failed = False

    if remedy_score_fn is not None:
        try:
            remedy_score = remedy_score_fn(cleaned)
            logger.warning("remedy_databricks_score text=%r score=%s", cleaned[:80], remedy_score)
        except Exception as exc:
            logger.warning("remedy_databricks_score failed text=%r: %s", cleaned[:80], exc, exc_info=True)
            if not config.LOCAL_VECTOR_SEARCH_ENABLED:
                raise
            remote_failed = True
            remedy_score = _best_corpus_similarity(cleaned, remedy_bundle, query_embedding.get)
    else:
        if not config.LOCAL_VECTOR_SEARCH_ENABLED:
            raise RuntimeError(
                "Databricks Vector Search is not configured for Remedy and local vector "
                "search is disabled (LOCAL_VECTOR_SEARCH_ENABLED=false); refusing to load "
                "an in-process embedding model."
            )
        logger.warning(
            "retrieval_backend=local_embedding source=Remedy text=%r (Databricks not configured for Remedy)",
            cleaned[:80],
        )
        remedy_score = _best_corpus_similarity(cleaned, remedy_bundle, query_embedding.get)
    if ipcenter_score_fn is not None:
        try:
            ipcenter_score = ipcenter_score_fn(cleaned)
        except Exception as exc:
            logger.warning("ipcenter_databricks_score failed text=%r: %s", cleaned[:80], exc, exc_info=True)
            if not config.LOCAL_VECTOR_SEARCH_ENABLED:
                raise
            remote_failed = True
            ipcenter_score = _ipcenter_text_similarity(cleaned, ipcenter_bundle, query_embedding.get)
    else:
        if not config.LOCAL_VECTOR_SEARCH_ENABLED:
            raise RuntimeError(
                "Databricks Vector Search is not configured for IPCenter and local vector "
                "search is disabled (LOCAL_VECTOR_SEARCH_ENABLED=false); refusing to load "
                "an in-process embedding model."
            )
        logger.warning(
            "retrieval_backend=local_embedding source=IPCenter text=%r (Databricks not configured for IPCenter)",
            cleaned[:80],
        )
        ipcenter_score = _ipcenter_text_similarity(cleaned, ipcenter_bundle, query_embedding.get)
    if remote_failed and remedy_score_fn is not None and ipcenter_score_fn is not None:
        remedy_score = _best_corpus_similarity(cleaned, remedy_bundle, query_embedding.get)
        ipcenter_score = _ipcenter_text_similarity(cleaned, ipcenter_bundle, query_embedding.get)
    scores = {"Remedy": round(remedy_score, 4), "IPCenter": round(ipcenter_score, 4)}

    if not remote_failed and remedy_score_fn is not None and ipcenter_score_fn is not None:
        if remedy_score <= 0.0 or ipcenter_score <= 0.0:
            return SourceClassification(text, "Unknown", 0.0, "text_similarity", False, scores)

    if remedy_score <= 0.0 and ipcenter_score <= 0.0:
        return SourceClassification(text, "Unknown", 0.0, "text_similarity", False, scores)

    if remedy_score >= ipcenter_score:
        source, top, other = "Remedy", remedy_score, ipcenter_score
    else:
        source, top, other = "IPCenter", ipcenter_score, remedy_score

    confidence = round(top / (top + other), 4) if (top + other) > 0 else 0.0
    return SourceClassification(text, source, confidence, "text_similarity", False, scores)
