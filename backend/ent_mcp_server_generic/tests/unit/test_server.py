"""Unit tests for src/server.py.

Importing server.py runs ``setup_logging()`` (Key Vault) and ``load_all_tools()``
at module scope, so both are stubbed **before** import to keep the suite offline
and deterministic. Tests then invoke the registered route handlers and the
pure-ASGI ``RequestContextMiddleware`` directly.
"""
import importlib
import json
import sys
from unittest.mock import AsyncMock, MagicMock

import pytest

from src.utils import log_context as lc

pytestmark = [pytest.mark.unit, pytest.mark.http]


@pytest.fixture(scope="module")
def server():
    """Import src.server with Key Vault / tool loading stubbed out."""
    import src.tool_loader as tl
    import src.utils.common_utils as cu

    sys.modules.pop("src.server", None)

    orig_setup = cu.setup_logging
    orig_load = tl.load_all_tools
    cu.setup_logging = MagicMock(name="setup_logging")
    tl.load_all_tools = MagicMock(name="load_all_tools", return_value=[])
    try:
        module = importlib.import_module("src.server")
    finally:
        cu.setup_logging = orig_setup
        tl.load_all_tools = orig_load
    return module


def _body(resp):
    return resp.body.decode("utf-8")


class TestSimpleEndpoints:
    async def test_health_check_returns_ok(self, server):
        resp = await server.health_check(None)
        assert resp.status_code == 200
        assert json.loads(_body(resp)) == {"status": "ok"}

    async def test_reload_tools_returns_loaded_modules(self, server):
        # server.load_all_tools is the stub bound at import time (returns []).
        resp = await server.reload_tools(None)
        assert resp.status_code == 200
        assert json.loads(_body(resp)) == {"loaded_modules": []}


class TestHtmlEndpoints:
    async def test_index_endpoint_renders_html(self, server):
        resp = await server.index_endpoint(MagicMock())
        assert resp.status_code == 200
        html = _body(resp)
        assert server.mcp.name in html
        assert "<table>" in html

    async def test_docs_endpoint_renders_html(self, server):
        resp = await server.root_endpoint(MagicMock())
        assert resp.status_code == 200
        assert "MCP endpoint" in _body(resp)

    async def test_build_docs_html_contains_server_name(self, server):
        tools = await server._get_tools_dict()
        html = server._build_docs_html(tools)
        assert server.mcp.name in html
        assert "Registered Tools" in html

    async def test_renders_tool_parameters(self, server, monkeypatch):
        """A registered tool with parameters exercises the param-rendering loops."""
        fake_tool = MagicMock()
        fake_tool.name = "_unit_fake_tool"
        fake_tool.description = "Fake tool description"
        fake_tool.parameters = {
            "properties": {
                "account_id": {
                    "type": "string",
                    "description": "the account id",
                    "default": "x",
                }
            }
        }

        async def fake_list_tools(*_a, **_k):
            return [fake_tool]

        monkeypatch.setattr(server.mcp, "list_tools", fake_list_tools)

        docs_html = server._build_docs_html(await server._get_tools_dict())
        index_resp = await server.index_endpoint(MagicMock())

        assert "account_id" in docs_html
        assert "_unit_fake_tool" in docs_html
        assert "account_id" in _body(index_resp)



class TestAddNewTool:
    async def test_missing_fields_returns_400_without_writing(self, server, monkeypatch):
        def fail_open(*_a, **_k):
            raise AssertionError("no file should be written on validation failure")

        monkeypatch.setattr("builtins.open", fail_open)
        request = MagicMock()
        request.json = AsyncMock(return_value={"key": "only_key"})  # missing "code"

        resp = await server.add_new_tool(request)

        assert resp.status_code == 400
        assert "Missing fields" in _body(resp)

    async def test_write_failure_returns_500(self, server, monkeypatch):
        monkeypatch.setattr(server.os, "makedirs", lambda *_a, **_k: None)
        monkeypatch.setattr(
            "builtins.open",
            MagicMock(side_effect=OSError("disk full")),
        )
        request = MagicMock()
        request.json = AsyncMock(return_value={"key": "t", "code": "X = 1"})

        resp = await server.add_new_tool(request)

        assert resp.status_code == 500
        assert "Failed to save tool" in _body(resp)

    async def test_success_returns_available_message(self, server, monkeypatch):
        monkeypatch.setattr(server.os, "makedirs", lambda *_a, **_k: None)
        # Mock open() so nothing is written to the real tools directory.
        fake_file = MagicMock()
        cm = MagicMock()
        cm.__enter__ = MagicMock(return_value=fake_file)
        cm.__exit__ = MagicMock(return_value=False)
        monkeypatch.setattr("builtins.open", MagicMock(return_value=cm))

        request = MagicMock()
        request.json = AsyncMock(return_value={"key": "widget", "code": "X = 1"})

        resp = await server.add_new_tool(request)

        assert resp.status_code == 200
        assert "widget" in _body(resp)
        fake_file.write.assert_called_once_with("X = 1")


class TestRequestContextMiddleware:
    async def test_binds_headers_into_context(self, server):
        captured = {}

        async def downstream(scope, receive, send):
            captured["user_id"] = lc.get_user_id()
            captured["thread_id"] = lc.get_thread_id()
            captured["message_id"] = lc.get_message_id()

        mw = server.RequestContextMiddleware(downstream)
        scope = {
            "type": "http",
            "headers": [
                (b"x-user-id", b"john.doe"),
                (b"x-thread-id", b"thread-9"),
                (b"x-message-id", b"msg-9"),
            ],
        }

        await mw(scope, AsyncMock(), AsyncMock())

        assert captured == {
            "user_id": "john.doe",
            "thread_id": "thread-9",
            "message_id": "msg-9",
        }
        # Context is reset after the request completes.
        assert lc.get_user_id() == "anonymous"

    async def test_non_http_scope_passes_through(self, server):
        downstream = AsyncMock()
        mw = server.RequestContextMiddleware(downstream)
        scope = {"type": "lifespan"}

        await mw(scope, AsyncMock(), AsyncMock())

        downstream.assert_awaited_once()

    async def test_downstream_exceptions_are_not_swallowed(self, server):
        async def boom(scope, receive, send):
            raise RuntimeError("downstream error")

        mw = server.RequestContextMiddleware(boom)
        scope = {"type": "http", "headers": []}

        with pytest.raises(RuntimeError):
            await mw(scope, AsyncMock(), AsyncMock())
