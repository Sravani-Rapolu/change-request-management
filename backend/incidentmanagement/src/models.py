"""Global model cache for incident classification and embeddings.

Loads SentenceTransformer models at application startup to avoid loading them
on every request. This significantly reduces response time and memory usage.
"""

import logging
from typing import Optional

try:
    from sentence_transformers import SentenceTransformer
except ImportError:
    SentenceTransformer = None

logger = logging.getLogger("workflow_recommender.models")

# Global model instances (lazy-loaded)
_remedy_model: Optional[SentenceTransformer] = None
_ipcenter_model: Optional[SentenceTransformer] = None

# Model names (can be customized)
REMEDY_MODEL_NAME = "sentence-transformers/all-mpnet-base-v2"
IPCENTER_MODEL_NAME = "sentence-transformers/all-mpnet-base-v2"


def initialize_models() -> None:
    """Load and cache SentenceTransformer models at application startup.
    
    Call this in @app.on_event("startup") to pre-load models so they're
    available for all requests without per-request loading overhead.
    """
    global _remedy_model, _ipcenter_model
    
    if SentenceTransformer is None:
        logger.warning("SentenceTransformer not available, skipping model initialization")
        return
    
    try:
        logger.info("Loading Remedy SentenceTransformer model: %s", REMEDY_MODEL_NAME)
        _remedy_model = SentenceTransformer(REMEDY_MODEL_NAME)
        logger.info("✅ Remedy model loaded successfully")
    except Exception as exc:
        logger.error("Failed to load Remedy model: %s", exc, exc_info=True)
        _remedy_model = None
    
    try:
        logger.info("Loading IPCenter SentenceTransformer model: %s", IPCENTER_MODEL_NAME)
        _ipcenter_model = SentenceTransformer(IPCENTER_MODEL_NAME)
        logger.info("✅ IPCenter model loaded successfully")
    except Exception as exc:
        logger.error("Failed to load IPCenter model: %s", exc, exc_info=True)
        _ipcenter_model = None
    
    if _remedy_model and _ipcenter_model:
        logger.info("✅ Models initialized successfully at startup")
    else:
        logger.warning("⚠️  Some models failed to load; requests will fall back to computing embeddings on-demand")


def unload_models() -> None:
    """Unload models from memory at application shutdown.
    
    Call this in @app.on_event("shutdown") to free GPU/CPU memory.
    """
    global _remedy_model, _ipcenter_model
    
    try:
        if _remedy_model is not None:
            logger.info("Unloading Remedy model")
            del _remedy_model
            _remedy_model = None
    except Exception as exc:
        logger.warning("Error unloading Remedy model: %s", exc)
    
    try:
        if _ipcenter_model is not None:
            logger.info("Unloading IPCenter model")
            del _ipcenter_model
            _ipcenter_model = None
    except Exception as exc:
        logger.warning("Error unloading IPCenter model: %s", exc)
    
    logger.info("Models unloaded")


def get_remedy_model() -> Optional[SentenceTransformer]:
    """Get the cached Remedy SentenceTransformer model.
    
    Returns None if the model failed to load or SentenceTransformer is unavailable.
    """
    return _remedy_model


def get_ipcenter_model() -> Optional[SentenceTransformer]:
    """Get the cached IPCenter SentenceTransformer model.
    
    Returns None if the model failed to load or SentenceTransformer is unavailable.
    """
    return _ipcenter_model


def are_models_loaded() -> bool:
    """Check if both models are successfully loaded."""
    return _remedy_model is not None and _ipcenter_model is not None
