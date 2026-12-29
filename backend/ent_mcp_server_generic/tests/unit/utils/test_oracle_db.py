"""Unit tests for src/utils/oracle_db.py.

``oracledb`` is patched in the module namespace so both the Thin (native async)
and Thick (sync API offloaded to a thread) paths run without a database.
"""
from unittest.mock import AsyncMock, MagicMock
import asyncio
import threading

import pytest

from src.utils import oracle_db

pytestmark = [pytest.mark.unit, pytest.mark.db]


@pytest.fixture
def fake_oracledb(monkeypatch):
    fake = MagicMock(name="oracledb")
    monkeypatch.setattr(oracle_db, "oracledb", fake)
    return fake


class TestThinMode:
    async def test_uses_connect_async(self, fake_oracledb):
        fake_oracledb.is_thin_mode.return_value = True
        async_conn = MagicMock(name="AsyncConnection")
        fake_oracledb.connect_async = AsyncMock(return_value=async_conn)

        conn = await oracle_db.connect_oracle(user="u", password="p", dsn="d")

        assert conn is async_conn
        fake_oracledb.connect_async.assert_awaited_once_with(user="u", password="p", dsn="d")
        fake_oracledb.connect.assert_not_called()


class TestThickMode:
    @pytest.fixture
    def sync_conn(self, fake_oracledb):
        fake_oracledb.is_thin_mode.return_value = False
        cursor = MagicMock(name="Cursor")
        cursor.fetchall.return_value = [("A", 1)]
        cursor.description = [("COL1",), ("COL2",)]
        conn = MagicMock(name="Connection")
        conn.cursor.return_value = cursor
        fake_oracledb.connect.return_value = conn
        return conn, cursor

    async def test_uses_sync_connect_not_connect_async(self, fake_oracledb, sync_conn):
        await oracle_db.connect_oracle(user="u", password="p", dsn="d")

        fake_oracledb.connect.assert_called_once_with(user="u", password="p", dsn="d")
        fake_oracledb.connect_async.assert_not_called()

    async def test_wrapper_exposes_async_cursor_api(self, fake_oracledb, sync_conn):
        raw_conn, raw_cursor = sync_conn

        conn = await oracle_db.connect_oracle(user="u", password="p", dsn="d")
        cursor = conn.cursor()
        await cursor.execute("SELECT :X FROM dual", {"X": 1})
        rows = await cursor.fetchall()
        cursor.close()
        await conn.close()

        raw_cursor.execute.assert_called_once_with("SELECT :X FROM dual", {"X": 1})
        assert rows == [("A", 1)]
        assert cursor.description == [("COL1",), ("COL2",)]
        raw_cursor.close.assert_called_once()
        raw_conn.close.assert_called_once()

    async def test_connect_error_propagates(self, fake_oracledb):
        fake_oracledb.is_thin_mode.return_value = False
        fake_oracledb.connect.side_effect = RuntimeError("ORA-12541")

        with pytest.raises(RuntimeError, match="ORA-12541"):
            await oracle_db.connect_oracle(user="u", password="p", dsn="d")

    async def test_async_with_closes_connection(self, fake_oracledb, sync_conn):
        raw_conn, _ = sync_conn

        conn = await oracle_db.connect_oracle(user="u", password="p", dsn="d")
        async with conn as entered:
            assert entered is conn

        raw_conn.__enter__.assert_called_once()
        raw_conn.__exit__.assert_called_once_with(None, None, None)

    async def test_async_with_closes_connection_on_error(self, fake_oracledb, sync_conn):
        raw_conn, _ = sync_conn
        conn = await oracle_db.connect_oracle(user="u", password="p", dsn="d")

        with pytest.raises(ValueError):
            async with conn:
                raise ValueError("boom")

        raw_conn.__exit__.assert_called_once()
        assert raw_conn.__exit__.call_args.args[0] is ValueError

    async def test_cursor_with_closes_cursor(self, fake_oracledb, sync_conn):
        _, raw_cursor = sync_conn
        conn = await oracle_db.connect_oracle(user="u", password="p", dsn="d")

        with conn.cursor() as cursor:
            await cursor.execute("SELECT 1 FROM dual")

        raw_cursor.__enter__.assert_called_once()
        raw_cursor.__exit__.assert_called_once_with(None, None, None)

    @pytest.mark.parametrize("operation", ["execute", "fetchall"])
    async def test_cancel_breaks_statement_and_closes_after_worker_returns(
        self, fake_oracledb, operation
    ):
        fake_oracledb.is_thin_mode.return_value = False
        started = threading.Event()
        release = threading.Event()
        events = []

        def blocking_call(*_args):
            started.set()
            release.wait(timeout=5)
            events.append("worker_returned")

        def break_statement():
            events.append("cancel")
            release.set()

        raw_cursor = MagicMock(name="Cursor")
        getattr(raw_cursor, operation).side_effect = blocking_call
        raw_conn = MagicMock(name="Connection")
        raw_conn.cursor.return_value = raw_cursor
        raw_conn.cancel.side_effect = break_statement
        raw_conn.close.side_effect = lambda: events.append("close")
        fake_oracledb.connect.return_value = raw_conn

        conn = await oracle_db.connect_oracle(user="u", password="p", dsn="d")
        cursor = conn.cursor()
        call = cursor.execute("SELECT 1 FROM dual") if operation == "execute" else cursor.fetchall()
        task = asyncio.create_task(call)
        await asyncio.to_thread(started.wait, 5)

        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        await conn.close()

        assert events == ["cancel", "worker_returned", "close"]
