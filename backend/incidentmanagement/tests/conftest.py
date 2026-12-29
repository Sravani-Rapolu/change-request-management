import pytest

from src import config


@pytest.fixture(autouse=True)
def _local_vector_search_enabled(monkeypatch):
    """Local FAISS/TF-IDF search is off by default in production; tests that exercise
    those code paths run with it on. Tests for the disabled mode override this."""
    monkeypatch.setattr(config, "LOCAL_VECTOR_SEARCH_ENABLED", True)
