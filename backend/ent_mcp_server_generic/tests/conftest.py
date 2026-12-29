"""Shared pytest fixtures for the ent_mcp_server_generic test suite.

These fixtures provide reusable, dependency-free doubles so unit tests can
exercise tool logic without touching a real Oracle database, HTTP endpoint,
or Azure Key Vault.

Fixture overview
----------------
- ``mock_oracle``   : Patch a tool module's ``oracledb`` + ``get_credential`` so
                      an awaited query returns caller-supplied rows/columns.
- ``fake_response`` : Build a minimal httpx-style Response double.

See tests/unit/tools/test_casper_get_service_details.py for a worked example.
"""
from __future__ import annotations

from typing import Any, Iterable, Sequence, Tuple
from unittest.mock import AsyncMock, MagicMock

import pytest


@pytest.fixture
def mock_oracle(monkeypatch):
    """Factory fixture that mocks Oracle access inside a tool module.

    Usage::

        conn, cursor = mock_oracle(
            "src.tools.casper_get_service_details",
            rows=[("PID1", None, "CIRC", "SVC", "UBI", 1)],
            columns=["PRODUCT_ACCOUNT_ID", "BILL_EFF_END_DATE",
                     "CIRCUIT_ID", "SERVICE_ID", "UBI", "OCCURRENCE_NUMBER"],
        )

    The returned ``cursor.execute`` / ``cursor.fetchall`` / ``conn.close`` are
    ``AsyncMock``s, and the module's ``connect_oracle`` is patched with an
    ``AsyncMock``. Pass ``connect_error`` or ``execute_error`` to simulate failures.
    """

    def _apply(
        module_path: str,
        rows: Sequence[Tuple[Any, ...]] | None = None,
        columns: Iterable[str] | None = None,
        *,
        connect_error: Exception | None = None,
        execute_error: Exception | None = None,
    ):
        import importlib

        module = importlib.import_module(module_path)

        cursor = MagicMock(name="cursor")
        cursor.execute = AsyncMock(side_effect=execute_error)
        cursor.fetchall = AsyncMock(return_value=list(rows or []))
        cursor.description = [(c,) for c in (columns or [])]
        cursor.close = MagicMock()

        conn = MagicMock(name="connection")
        conn.cursor = MagicMock(return_value=cursor)
        conn.close = AsyncMock()

        # Mirror AsyncConnection: leaving ``async with conn`` closes it.
        async def _aexit(*_exc_info):
            await conn.close()

        conn.__aenter__ = AsyncMock(return_value=conn)
        conn.__aexit__ = AsyncMock(side_effect=_aexit)

        fake_oracledb = MagicMock(name="oracledb")
        fake_oracledb.makedsn = MagicMock(return_value="FAKE_DSN")
        connect = AsyncMock(return_value=conn, side_effect=connect_error)

        monkeypatch.setattr(module, "oracledb", fake_oracledb, raising=False)
        monkeypatch.setattr(module, "connect_oracle", connect, raising=False)
        # Tools import get_credential into their own namespace; stub it so no
        # Key Vault call is attempted.
        if hasattr(module, "get_credential"):
            monkeypatch.setattr(
                module, "get_credential", lambda *_a, **_k: "stub-secret"
            )
        return conn, cursor

    return _apply


@pytest.fixture
def fake_response():
    """Factory for a minimal httpx.Response-like double.

    Usage::

        resp = fake_response(status_code=200, json_data={"ok": True})
    """

    def _make(status_code: int = 200, json_data: Any = None, text: str = ""):
        resp = MagicMock(name="httpx.Response")
        resp.status_code = status_code
        resp.json = MagicMock(return_value=json_data)
        resp.text = text
        resp.is_success = 200 <= status_code < 300
        resp.raise_for_status = MagicMock()
        return resp

    return _make
