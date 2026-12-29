#!/usr/bin/env python
from pathlib import Path
import os

import uvicorn


# Ensure relative data paths in mop_api.py resolve correctly no matter where this script is launched.
BASE_DIR = Path(__file__).resolve().parent
os.chdir(BASE_DIR)

from mop_api import app

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
