#!/usr/bin/env python
"""Run the aligned change-request backend on port 8001.

This entrypoint serves `src.api:app`, which is the compatibility wrapper that
loads the legacy engine from `change-request-backend/legacy_engine/mop_api.py` while using artifacts
from `change-request-backend/data` and `change-request-backend/models`.
"""

from pathlib import Path
import os
import sys

import uvicorn

# Windows can default process stdout/stderr to cp1252, which crashes on the
# unicode symbols (e.g. checkmarks) some modules print.
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

BASE_DIR = Path(__file__).resolve().parent
os.chdir(BASE_DIR)

from src.api import app


if __name__ == "__main__":
    try:
        uvicorn.run(app, host="0.0.0.0", port=8001)
    except KeyboardInterrupt:
        # Normal Ctrl+C shutdown on Windows can bubble a KeyboardInterrupt.
        pass
