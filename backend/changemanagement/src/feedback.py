"""JSON feedback store for Change Management.

Remedy and IPCentre write to separate folders under ``logs/``:

- ``logs/remedy/feedback_log.json`` / ``feedback_submit.json``
- ``logs/ipcentre/feedback_log.json`` / ``feedback_submit.json``
"""

from __future__ import annotations

import json
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

_LOCK = threading.Lock()
_BACKEND_ROOT = Path(__file__).resolve().parents[1]
LOGS_ROOT = _BACKEND_ROOT / "logs"

Channel = Literal["remedy", "ipcentre"]
Kind = Literal["log", "submit"]


def normalize_channel(channel: str | None) -> Channel:
    if str(channel or "").strip().lower() == "ipcentre":
        return "ipcentre"
    return "remedy"


def store_path(channel: str | None = "remedy", kind: Kind = "log") -> Path:
    resolved = normalize_channel(channel)
    folder = LOGS_ROOT / resolved
    filename = "feedback_submit.json" if kind == "submit" else "feedback_log.json"
    if resolved == "ipcentre":
        env_key = "MOP_IPCENTRE_FEEDBACK_SUBMIT_JSON" if kind == "submit" else "MOP_IPCENTRE_FEEDBACK_JSON"
    else:
        env_key = "MOP_FEEDBACK_SUBMIT_JSON" if kind == "submit" else "MOP_FEEDBACK_JSON"
    return Path(os.environ.get(env_key, str(folder / filename)))


def persist_change_feedback(
    entry: dict[str, Any],
    channel: str | None = "remedy",
    kind: Kind = "log",
) -> dict[str, Any]:
    """Append one feedback record to the channel JSON array. Returns the stored record."""
    resolved = normalize_channel(channel)
    record = {
        "id": str(uuid.uuid4()),
        "logged_at": datetime.now(timezone.utc).isoformat(),
        "channel": resolved,
        **entry,
    }
    path = store_path(resolved, kind)
    path.parent.mkdir(parents=True, exist_ok=True)

    with _LOCK:
        entries: list[Any] = []
        if path.exists():
            raw = path.read_text(encoding="utf-8").strip()
            if raw:
                try:
                    loaded = json.loads(raw)
                    if isinstance(loaded, list):
                        entries = loaded
                except json.JSONDecodeError:
                    entries = []
        entries.append(record)
        path.write_text(json.dumps(entries, indent=2, ensure_ascii=True), encoding="utf-8")

    return record
