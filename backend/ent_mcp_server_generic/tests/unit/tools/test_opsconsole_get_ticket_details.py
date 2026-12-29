"""Unit tests for src/tools/opsconsole_get_ticket_details.py.

HTTP is fully mocked via a fake async client; credentials are stubbed. The
happy-path uses tickets with no ``LOA`` attachment so the NTLM/HTML fetch
branch (covered separately) is not exercised.
"""
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

import src.tools.opsconsole_get_ticket_details as ops_module
from src.tools.opsconsole_get_ticket_details import (
    tool as ops_tool,
    extract_loa_html,
)

pytestmark = [pytest.mark.unit, pytest.mark.http]

MODULE_PATH = "src.tools.opsconsole_get_ticket_details"


def _resp(status_code=200, json_data=None, text="", raise_status=False):
    resp = MagicMock(name="response")
    resp.status_code = status_code
    resp.json = MagicMock(return_value=json_data)
    resp.text = text
    resp.headers = {}
    if raise_status:
        req = httpx.Request("GET", "https://svc.test")
        r = httpx.Response(status_code, request=req)
        resp.raise_for_status = MagicMock(
            side_effect=httpx.HTTPStatusError("http error", request=req, response=r)
        )
    else:
        resp.raise_for_status = MagicMock()
    return resp


class FakeClient:
    def __init__(self, queue):
        self._queue = list(queue)
        self.calls = []
        self.closed = False

    async def post(self, url, **kwargs):
        self.calls.append(("post", url, kwargs))
        return self._next()

    async def get(self, url, **kwargs):
        self.calls.append(("get", url, kwargs))
        return self._next()

    async def aclose(self):
        self.closed = True

    def _next(self):
        item = self._queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


@pytest.fixture
def patch_http(monkeypatch):
    def _apply(queue):
        client = FakeClient(queue)
        factory = MagicMock(return_value=client)
        monkeypatch.setattr(ops_module, "get_async_http_client", factory)
        monkeypatch.setattr(ops_module, "get_credential", lambda *_a, **_k: "cred")
        return client, factory

    return _apply


TOKEN_OK = {"access_token": "tok"}


async def call(**kwargs):
    return await ops_tool(**kwargs)


class TestTicketDetailsValidation:
    @pytest.mark.parametrize(
        "ticket_id",
        [
            "",                 # empty
            "abc",              # non-digit
            "123<script>",      # injection attempt
            "1" * 51,           # exceeds MAX_TICKET_ID_LEN (50)
        ],
    )
    async def test_invalid_input_returns_validation_error_without_http(
        self, patch_http, ticket_id
    ):
        _client, factory = patch_http([])

        result = await call(ticket_id=ticket_id)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()


class TestTicketDetailsHappyPath:
    async def test_success_extracts_required_fields_no_loa(self, patch_http):
        resp_json = {
            "ticketId": "123456",
            "title": "Test ticket",
            "status": "OPEN",
            "queueName": "QUEUE-A",
            "service": {"serviceId": "123456789"},
            "attachments": [{"documentName": "OTHER", "path": "http://x/doc"}],
            "unexpected_field": "dropped",
        }
        client, _factory = patch_http([_resp(json_data=TOKEN_OK), _resp(json_data=resp_json)])

        result = await call(ticket_id="123456")

        assert result["success"] is True
        assert result["error"] is None
        res = result["result"]
        assert res["ticketId"] == "123456"
        assert res["title"] == "Test ticket"
        assert res["status"] == "OPEN"
        assert res["service"] == {"serviceId": "123456789"}
        assert "unexpected_field" not in res
        # No LOA attachment -> no LOA content extracted.
        assert res["loa_url"] is None
        assert res["loa_html"] is None
        assert client.closed is True

    async def test_success_with_null_attachments(self, patch_http):
        resp_json = {"ticketId": "123456", "attachments": None}
        patch_http([_resp(json_data=TOKEN_OK), _resp(json_data=resp_json)])

        result = await call(ticket_id="123456")

        assert result["success"] is True
        assert result["result"]["loa_url"] is None


class TestTicketDetailsFailures:
    async def test_oauth_401_returns_authentication_error(self, patch_http):
        patch_http([_resp(status_code=401, raise_status=True)])

        result = await call(ticket_id="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_network_error_returns_connection_error(self, patch_http):
        patch_http([httpx.ConnectError("boom")])

        result = await call(ticket_id="123456")

        assert result["error"]["type"] == "ConnectionError"

    async def test_missing_access_token_returns_authentication_error(self, patch_http):
        patch_http([_resp(json_data={})])

        result = await call(ticket_id="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_invalid_json_returns_query_error(self, patch_http):
        bad = _resp()
        bad.json = MagicMock(side_effect=ValueError("not json"))
        patch_http([bad])

        result = await call(ticket_id="123456")

        assert result["error"]["type"] == "QueryError"

    async def test_ticket_404_returns_query_error(self, patch_http):
        patch_http(
            [_resp(json_data=TOKEN_OK), _resp(status_code=404, raise_status=True)]
        )

        result = await call(ticket_id="123456")

        assert result["error"]["type"] == "QueryError"

    async def test_ticket_401_returns_authentication_error(self, patch_http):
        patch_http(
            [_resp(json_data=TOKEN_OK), _resp(status_code=401, raise_status=True)]
        )

        result = await call(ticket_id="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_ticket_network_error_returns_connection_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), httpx.ConnectError("boom")])

        result = await call(ticket_id="123456")

        assert result["error"]["type"] == "ConnectionError"


class TestExtractLoaHtml:
    async def test_no_loa_attachment_returns_all_none(self):
        client = FakeClient([])

        loa_url, loa_html, error = await extract_loa_html(
            [{"documentName": "OTHER", "path": "http://x/doc"}], client
        )

        assert (loa_url, loa_html, error) == (None, None, None)

    async def test_loa_found_returns_third_table(self, monkeypatch):
        monkeypatch.setattr(
            ops_module, "get_service_credentials", AsyncMock(return_value=("u", "p"))
        )
        monkeypatch.setattr(ops_module, "HttpNtlmAuth", MagicMock())
        html = "<html><table>1</table><table>2</table><table><tr><td>third</td></tr></table></html>"
        client = FakeClient([_resp(text=html)])

        loa_url, loa_html, error = await extract_loa_html(
            [{"documentName": "LOA", "path": "http://orion/loa"}], client
        )

        assert loa_url == "http://orion/loa"
        assert error is None
        assert "third" in loa_html

    async def test_loa_fetch_error_refreshes_credentials_and_returns_error(self, monkeypatch):
        monkeypatch.setattr(
            ops_module, "get_service_credentials", AsyncMock(return_value=("u", "p"))
        )
        monkeypatch.setattr(ops_module, "HttpNtlmAuth", MagicMock())
        refresh = AsyncMock()
        monkeypatch.setattr(ops_module, "refresh_service_credentials", refresh)
        client = FakeClient([httpx.ConnectError("network down")])

        loa_url, loa_html, error = await extract_loa_html(
            [{"documentName": "LOA", "path": "http://orion/loa"}], client
        )

        assert loa_url == "http://orion/loa"
        assert loa_html is None
        assert error
        refresh.assert_awaited_once()
