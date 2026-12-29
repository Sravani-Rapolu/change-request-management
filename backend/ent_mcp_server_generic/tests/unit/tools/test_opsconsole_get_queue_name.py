"""Unit tests for src/tools/opsconsole_get_queue_name.py.

HTTP is fully mocked via a fake async client; credentials are stubbed.
"""
from unittest.mock import MagicMock

import httpx
import pytest

import src.tools.opsconsole_get_queue_name as ops_module
from src.tools.opsconsole_get_queue_name import tool as ops_tool

pytestmark = [pytest.mark.unit, pytest.mark.http]

MODULE_PATH = "src.tools.opsconsole_get_queue_name"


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


class TestQueueNameValidation:
    @pytest.mark.parametrize(
        "ticket_id",
        [
            "",                 # empty
            "abc",              # non-digit
            "12345<script>",    # injection attempt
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


class TestQueueNameHappyPath:
    async def test_success_returns_queue_name(self, patch_http):
        client, _factory = patch_http(
            [_resp(json_data=TOKEN_OK), _resp(json_data={"queueName": "QUEUE-A"})]
        )

        result = await call(ticket_id="123456")

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == {"ticket_id": "123456", "queue_name": "QUEUE-A"}
        get_call = next(c for c in client.calls if c[0] == "get")
        assert get_call[2]["headers"]["Authorization"] == "Bearer tok"
        assert client.closed is True

    async def test_missing_queue_name_key_returns_none(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(json_data={})])

        result = await call(ticket_id="123456")

        assert result["success"] is True
        assert result["result"] == {"ticket_id": "123456", "queue_name": None}


class TestQueueNameFailures:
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
