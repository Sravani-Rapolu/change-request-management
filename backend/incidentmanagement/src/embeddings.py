from __future__ import annotations

import json
import logging
from functools import lru_cache
from typing import List
from urllib import error as urllib_error
from urllib import request

import numpy as np

from . import config
from .config import EMBED_MODEL_DIR

logger = logging.getLogger("workflow_recommender.embeddings")


def _compute_embeddings_via_databricks(texts: List[str]) -> np.ndarray:
    """Compute embeddings by calling a Databricks Foundation Model API serving endpoint.

    Uses the same OpenAI-compatible contract as Databricks' own Vector Search Delta Sync
    indexes (POST .../serving-endpoints/<name>/invocations, body {"input": [...]}, response
    {"data": [{"embedding": [...]}, ...]}), so no transformer model is loaded in this process.
    """
    from . import keyvault

    host = config.DATABRICKS_HOST.rstrip("/")
    token = keyvault.get_secret_or_env(
        "DATABRICKS_VS_TOKEN_SECRET_NAME", "DATABRICKS_TOKEN", config.DATABRICKS_TOKEN_SECRET_NAME
    )
    if not token:
        raise ValueError(
            "DATABRICKS_TOKEN_SECRET_NAME / DATABRICKS_TOKEN_SECRET_NAME (Key Vault) or "
            "DATABRICKS_TOKEN (local) is required to call the Databricks embedding endpoint."
        )

    url = f"{host}/serving-endpoints/{config.DATABRICKS_EMBEDDING_ENDPOINT_NAME}/invocations"
    req = request.Request(
        url=url,
        data=json.dumps({"input": texts}).encode("utf-8"),
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
    )

    logger.info("embedding_request backend=databricks endpoint=%s count=%d", config.DATABRICKS_EMBEDDING_ENDPOINT_NAME, len(texts))
    try:
        with request.urlopen(req, timeout=config.DATABRICKS_EMBEDDING_TIMEOUT_SEC) as resp:
            raw = resp.read().decode("utf-8")
    except urllib_error.HTTPError as exc:
        error_body = ""
        try:
            error_body = exc.read().decode("utf-8")
        except Exception:
            pass
        logger.error(
            "embedding_request failed backend=databricks endpoint=%s http_status=%s",
            config.DATABRICKS_EMBEDDING_ENDPOINT_NAME, exc.code, exc_info=True,
        )
        raise ValueError(
            f"Databricks embedding endpoint '{config.DATABRICKS_EMBEDDING_ENDPOINT_NAME}' "
            f"returned HTTP {exc.code}: {error_body or exc.reason}"
        ) from exc
    except urllib_error.URLError as exc:
        logger.error(
            "embedding_request failed backend=databricks endpoint=%s reason=%s",
            config.DATABRICKS_EMBEDDING_ENDPOINT_NAME, exc.reason, exc_info=True,
        )
        raise ValueError(
            f"Databricks embedding endpoint '{config.DATABRICKS_EMBEDDING_ENDPOINT_NAME}' "
            f"request failed: {exc.reason}"
        ) from exc
    logger.info("embedding_request completed backend=databricks count=%d", len(texts))

    parsed = json.loads(raw)
    rows = sorted(parsed["data"], key=lambda row: row.get("index", 0))
    return np.array([row["embedding"] for row in rows], dtype=np.float32)


@lru_cache(maxsize=1)
def _get_local_embedder():
    """Lazy-load a local sentence-transformers model (dev-only fallback).

    Only reached when DATABRICKS_HOST isn't configured (e.g. pure offline dev) — in
    nonprod/prod DATABRICKS_HOST is always set, so this never runs there.
    """
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError:
        raise ImportError(
            "sentence-transformers is required for local embeddings. "
            "Install with: pip install sentence-transformers"
        )

    if EMBED_MODEL_DIR.exists():
        return SentenceTransformer(str(EMBED_MODEL_DIR), local_files_only=True)
    return SentenceTransformer("all-MiniLM-L6-v2")


def compute_embeddings(texts: List[str]) -> np.ndarray:
    """Compute embeddings for a list of texts.

    Calls the Databricks embedding serving endpoint (config.DATABRICKS_EMBEDDING_ENDPOINT_NAME)
    when config.DATABRICKS_HOST is configured — the normal case in nonprod/prod, and the reason
    no transformer model needs to be loaded in this process there. Only falls back to a local
    sentence-transformers model when DATABRICKS_HOST is unset, and only if explicitly allowed
    via LOCAL_VECTOR_SEARCH_ENABLED (dev-only; never true in nonprod/prod, see config.py).

    Args:
        texts: List of text strings to embed.

    Returns:
        numpy array of shape (len(texts), embedding_dim).
    """
    if not texts:
        return np.array([])

    if config.DATABRICKS_HOST:
        return _compute_embeddings_via_databricks(texts)

    if not config.LOCAL_VECTOR_SEARCH_ENABLED:
        raise RuntimeError(
            "DATABRICKS_HOST is not configured and local vector search is disabled "
            "(LOCAL_VECTOR_SEARCH_ENABLED=false); refusing to load an in-process embedding model."
        )
    logger.warning("retrieval_backend=local_embedding reason=databricks_host_unset count=%d", len(texts))
    embedder = _get_local_embedder()
    embeddings = embedder.encode(texts, convert_to_numpy=True, show_progress_bar=False)
    return embeddings.astype(np.float32)


def build_faiss_index(embeddings: np.ndarray):
    """Build a FAISS index from embeddings.
    
    Args:
        embeddings: numpy array of shape (n_samples, embedding_dim).
        
    Returns:
        FAISS index object.
    """
    try:
        import faiss
    except ImportError:
        raise ImportError("faiss-cpu is required. Install with: pip install faiss-cpu")

    if len(embeddings) == 0:
        raise ValueError("Cannot build FAISS index from empty embeddings.")

    embedding_dim = embeddings.shape[1]
    index = faiss.IndexFlatL2(embedding_dim)
    index.add(embeddings)
    return index


def search_faiss_index(
    index,
    query_embedding: np.ndarray,
    k: int,
) -> tuple[List[int], List[float]]:
    """Search FAISS index for k nearest neighbors.
    
    Args:
        index: FAISS index object.
        query_embedding: numpy array of shape (1, embedding_dim) or (embedding_dim,).
        k: number of nearest neighbors to return.
        
    Returns:
        Tuple of (indices, distances) where distances are L2 distances.
        Convert to similarity with: similarity = 1 / (1 + distance)
    """
    if query_embedding.ndim == 1:
        query_embedding = query_embedding.reshape(1, -1)

    distances, indices = index.search(query_embedding, k)
    return indices[0].tolist(), distances[0].tolist()


def l2_distance_to_similarity(distance: float) -> float:
    """Convert L2 distance to similarity score (0-1)."""
    return 1.0 / (1.0 + distance)
