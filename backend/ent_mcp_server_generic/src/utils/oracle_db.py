"""Oracle connection helper that works in both python-oracledb Thin and Thick modes.

``oracledb.connect_async()`` is Thin-only: once ``init_oracle_client()`` enables
Thick mode it raises DPY-2053. In Thick mode the synchronous API is used instead,
with blocking calls offloaded to a worker thread. Both paths expose the same
awaitable subset the tools rely on: ``conn.cursor()``, ``await cursor.execute()``,
``await cursor.fetchall()``, ``cursor.description``, ``cursor.close()``,
``await conn.close()``, ``async with conn:`` and ``with conn.cursor() as cur:``.
"""

import asyncio
from typing import Any

import oracledb


async def _wait_for_worker(task: asyncio.Task) -> None:
    """Block until the worker thread finishes; the caller re-raises its own cancellation."""
    while not task.done():
        try:
            await asyncio.wait({task})
        except asyncio.CancelledError:
            pass


class _ThreadedCursor:
    def __init__(self, cursor: "oracledb.Cursor", owner: "_ThreadedConnection"):
        self._cursor = cursor
        self._owner = owner

    def __enter__(self) -> "_ThreadedCursor":
        self._cursor.__enter__()
        return self

    def __exit__(self, *exc_info) -> None:
        self._cursor.__exit__(*exc_info)

    @property
    def description(self):
        return self._cursor.description

    async def execute(self, statement: str, parameters: Any = None) -> None:
        await self._owner._run(self._cursor.execute, statement, parameters)

    async def fetchall(self) -> list:
        return await self._owner._run(self._cursor.fetchall)

    def close(self) -> None:
        self._cursor.close()


class _ThreadedConnection:
    def __init__(self, conn: "oracledb.Connection"):
        self._conn = conn

    async def __aenter__(self) -> "_ThreadedConnection":
        self._conn.__enter__()
        return self

    async def __aexit__(self, *exc_info) -> None:
        # Same as AsyncConnection: roll back and close; no-op if already closed.
        await asyncio.to_thread(self._conn.__exit__, *exc_info)

    async def _run(self, fn, *args):
        """Run a blocking driver call on a worker thread; no worker outlives the call."""
        # shield keeps the worker task alive so it can be awaited after cancellation.
        task = asyncio.create_task(asyncio.to_thread(fn, *args))
        try:
            return await asyncio.shield(task)
        except asyncio.CancelledError:
            self._conn.cancel()  # breaks the running statement so the worker can return
            await _wait_for_worker(task)
            raise

    def cursor(self) -> _ThreadedCursor:
        return _ThreadedCursor(self._conn.cursor(), self)

    async def close(self) -> None:
        await asyncio.to_thread(self._conn.close)


async def connect_oracle(user: str, password: str, dsn: str):
    """Open an Oracle connection using the API supported by the active driver mode."""
    if oracledb.is_thin_mode():
        return await oracledb.connect_async(user=user, password=password, dsn=dsn)
    conn = await asyncio.to_thread(oracledb.connect, user=user, password=password, dsn=dsn)
    return _ThreadedConnection(conn)
