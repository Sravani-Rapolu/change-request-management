"""Databricks Vector Search retrieval backend.

Queries a managed-embeddings Delta Sync index (embeddings computed server-side
by Databricks from a text column) so callers only ever send raw query text —
no local embedding model is required for this retrieval path.
"""

from __future__ import annotations

import concurrent.futures
import logging
import threading
from typing import Dict, List

from . import config

LOGGER = logging.getLogger("workflow_recommender.vector_search")

_vs_client = None
_vs_client_lock = threading.Lock()
_index_cache: dict = {}
_index_cache_lock = threading.Lock()

# Dedicated pool for blocking Databricks SDK calls, kept separate from FastAPI's own
# threadpool so a stuck call doesn't eat into capacity for unrelated requests.
_VS_CALL_EXECUTOR = concurrent.futures.ThreadPoolExecutor(max_workers=8, thread_name_prefix="databricks-vs")


def _run_with_timeout(func, timeout_sec: float, *args, **kwargs):
    """Run a blocking Databricks SDK call with a hard wall-clock timeout.

    The underlying databricks-ai-search client issues `requests.Session.request(...)`
    calls with no `timeout=` kwarg anywhere, so an unreachable/slow endpoint hangs the
    calling thread indefinitely. Bounding it here lets callers fail fast and fall back
    (predict.py/classify_source.py already catch and fall back on any Exception) instead
    of hanging until the hosting platform's ingress kills the connection.
    """
    future = _VS_CALL_EXECUTOR.submit(func, *args, **kwargs)
    try:
        return future.result(timeout=timeout_sec)
    except concurrent.futures.TimeoutError as exc:
        name = getattr(func, "__name__", repr(func))
        LOGGER.warning("Databricks Vector Search call '%s' exceeded %.0fs timeout", name, timeout_sec)
        raise TimeoutError(f"Databricks Vector Search call '{name}' timed out after {timeout_sec:.0f}s") from exc


def index_settings(source: str = "Remedy") -> dict:
    if source == "IPCenter":
        return {
            "endpoint": config.DATABRICKS_VS_ENDPOINT_NAME,
            "index": config.IPCENTER_DATABRICKS_VS_INDEX_NAME,
            "text_column": config.IPCENTER_DATABRICKS_VS_TEXT_COLUMN,
            "workflow_column": config.IPCENTER_DATABRICKS_VS_WORKFLOW_COLUMN,
            "columns": config.IPCENTER_DATABRICKS_VS_COLUMNS,
        }
    if source != "Remedy":
        raise ValueError("source must be Remedy or IPCenter")
    return {
        "endpoint": config.DATABRICKS_VS_ENDPOINT_NAME,
        "index": config.DATABRICKS_VS_INDEX_NAME,
        "text_column": config.DATABRICKS_VS_TEXT_COLUMN,
        "workflow_column": config.DATABRICKS_VS_WORKFLOW_COLUMN,
        "columns": config.DATABRICKS_VS_COLUMNS,
    }


def is_configured(source: str = "Remedy") -> bool:
    settings = index_settings(source)
    return bool(settings["endpoint"] and settings["index"])


def _build_client():
    from databricks.vector_search.client import VectorSearchClient

    from . import keyvault

    workspace_url = config.DATABRICKS_HOST
    if not workspace_url:
        raise ValueError("DATABRICKS_HOST is required for Databricks Vector Search.")
    token = keyvault.get_secret_or_env("DATABRICKS_VS_TOKEN_SECRET_NAME", "DATABRICKS_TOKEN", config.DATABRICKS_TOKEN_SECRET_NAME)
    if not token:
        raise ValueError(
            "Databricks Vector Search requires a workspace token. Set "
            "DATABRICKS_VS_TOKEN_SECRET_NAME / DATABRICKS_TOKEN_SECRET_NAME (Key Vault) or DATABRICKS_TOKEN (local)."
        )
    return VectorSearchClient(
        workspace_url=workspace_url,
        personal_access_token=token,
        disable_notice=True,
    )


def _get_client():
    global _vs_client
    if _vs_client is not None:
        return _vs_client
    with _vs_client_lock:
        if _vs_client is None:
            try:
                _vs_client = _run_with_timeout(_build_client, config.DATABRICKS_VS_SETUP_TIMEOUT_SEC)
            except Exception:
                LOGGER.error("Failed to build Databricks VectorSearchClient", exc_info=True)
                raise
        return _vs_client


def _get_index(source: str = "Remedy"):
    settings = index_settings(source)
    if not is_configured(source):
        raise ValueError(f"Databricks Vector Search index is not configured for {source}.")
    cache_key = (settings["endpoint"], settings["index"])
    with _index_cache_lock:
        cached = _index_cache.get(cache_key)
        if cached is not None:
            return cached
        client = _get_client()
        try:
            index = _run_with_timeout(
                client.get_index,
                config.DATABRICKS_VS_SETUP_TIMEOUT_SEC,
                endpoint_name=settings["endpoint"],
                index_name=settings["index"],
            )
        except Exception:
            LOGGER.error("Failed to get Databricks Vector Search index source=%s endpoint=%s index=%s", source, settings["endpoint"], settings["index"], exc_info=True)
            raise
        _index_cache[cache_key] = index
        return index


def query_similar_rows(
    query_text: str, top_n: int, source: str = "Remedy", filters: dict | None = None,
) -> List[Dict[str, str]]:
    """Query the index and return result rows as dicts.

    Each dict contains every column configured for the selected source
    plus a ``_score`` key holding the similarity score Databricks assigned
    to that row (Databricks appends it as the last value of each result row).
    """
    index = _get_index(source)
    columns = index_settings(source)["columns"]
    options = {"filters": filters} if filters else {}
    try:
        results = _run_with_timeout(
            index.similarity_search,
            config.DATABRICKS_VS_QUERY_TIMEOUT_SEC,
            query_text=query_text,
            columns=columns,
            num_results=top_n,
            **options,
        )
    except Exception:
        LOGGER.error("Databricks Vector Search similarity_search failed source=%s top_n=%d", source, top_n, exc_info=True)
        raise
    return _result_rows(results, columns)


def _result_rows(results: dict, columns: List[str]) -> List[Dict[str, str]]:
    data_array = results.get("result", {}).get("data_array", [])

    rows: List[Dict[str, str]] = []
    for record in data_array:
        values = record[: len(columns)]
        score = record[len(columns)] if len(record) > len(columns) else 0.0
        row = {col: ("" if val is None else str(val)) for col, val in zip(columns, values)}
        row["_score"] = score
        rows.append(row)
    return rows


def find_incident_record(incident_number: str, source: str = "Remedy") -> Dict[str, str] | None:
    index = _get_index(source)
    columns = index_settings(source)["columns"]
    id_columns = ["incident_number", "ipradar_id"] if source == "IPCenter" else ["incident_number"]
    for column in id_columns:
        try:
            results = _run_with_timeout(
                index.similarity_search,
                config.DATABRICKS_VS_QUERY_TIMEOUT_SEC,
                columns=columns,
                filters={column: incident_number},
                num_results=1,
            )
        except Exception:
            LOGGER.error("Databricks Vector Search lookup failed source=%s column=%s", source, column, exc_info=True)
            raise
        rows = _result_rows(results, columns)
        if rows:
            return {key: value for key, value in rows[0].items() if key != "_score"}
    return None


def incident_number_exists(incident_number: str, source: str = "Remedy") -> bool:
    """Exact-match lookup — True if ``incident_number`` exists in the real-time
    source index. Uses a column filter rather than semantic search, so no
    query text/embedding is needed.
    """
    return find_incident_record(incident_number, source) is not None


def best_similarity_score(query_text: str, source: str = "Remedy") -> float:
    """Highest similarity score for ``query_text`` against the selected source index."""
    rows = query_similar_rows(query_text, top_n=1, source=source)
    return float(rows[0]["_score"]) if rows else 0.0
