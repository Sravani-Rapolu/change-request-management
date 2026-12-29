"""Compatibility wrapper: run the bundled legacy engine from this entrypoint.

This keeps `python -m uvicorn src.api:app` working while delegating behavior to
the bundled legacy engine. Remedy retrieval uses Databricks Vector Search;
IPCentre continues to use its local artifacts.
"""

from __future__ import annotations

import importlib.util
import os
from pathlib import Path


_THIS_FILE = Path(__file__).resolve()
_CHANGE_REQUEST_BACKEND_DIR = _THIS_FILE.parents[1]
_OLD_BACKEND_FILE = _CHANGE_REQUEST_BACKEND_DIR / "legacy_engine" / "mop_api.py"

os.environ.setdefault(
    "MOP_FEEDBACK_LOG",
    str(_CHANGE_REQUEST_BACKEND_DIR / "logs" / "remedy" / "mop_feedback_log.jsonl"),
)
os.environ.setdefault(
    "MOP_FEEDBACK_JSON",
    str(_CHANGE_REQUEST_BACKEND_DIR / "logs" / "remedy" / "feedback_log.json"),
)
os.environ.setdefault(
    "MOP_FEEDBACK_SUBMIT_JSON",
    str(_CHANGE_REQUEST_BACKEND_DIR / "logs" / "remedy" / "feedback_submit.json"),
)
os.environ.setdefault(
    "MOP_IPCENTRE_FEEDBACK_LOG",
    str(_CHANGE_REQUEST_BACKEND_DIR / "logs" / "ipcentre" / "mop_feedback_log.jsonl"),
)
os.environ.setdefault(
    "MOP_IPCENTRE_FEEDBACK_JSON",
    str(_CHANGE_REQUEST_BACKEND_DIR / "logs" / "ipcentre" / "feedback_log.json"),
)
os.environ.setdefault(
    "MOP_IPCENTRE_FEEDBACK_SUBMIT_JSON",
    str(_CHANGE_REQUEST_BACKEND_DIR / "logs" / "ipcentre" / "feedback_submit.json"),
)

_spec = importlib.util.spec_from_file_location("old_mop_api", _OLD_BACKEND_FILE)
if _spec is None or _spec.loader is None:
    raise RuntimeError(f"Unable to load old backend module from {_OLD_BACKEND_FILE}")

_old_module = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_old_module)

# Expose the legacy application and router for standalone and hub hosting.
app = _old_module.app
router = _old_module.router
