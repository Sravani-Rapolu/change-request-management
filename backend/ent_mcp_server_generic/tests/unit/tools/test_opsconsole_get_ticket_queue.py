"""Unit tests for src/tools/opsconsole_get_ticket_queue.py.

HTTP is fully mocked via a fake async client; credentials are stubbed.
"""
from unittest.mock import MagicMock

import httpx
import pytest

import src.tools.opsconsole_get_ticket_queue as ops_module
from src.tools.opsconsole_get_ticket_queue import tool as ops_tool

pytestmark = [pytest.mark.unit, pytest.mark.http]

MODULE_PATH = "src.tools.opsconsole_get_ticket_queue"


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


class TestTicketQueueValidation:
    @pytest.mark.parametrize(
        "queue_name",
        [
            "",             # empty
            "Q" * 101,      # exceeds MAX_QUEUE_NAME_LEN (100)
        ],
    )
    async def test_invalid_queue_name_returns_validation_error_without_http(
        self, patch_http, queue_name
    ):
        _client, factory = patch_http([])

        result = await call(queue_name=queue_name)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()

    async def test_invalid_date_filter_returns_validation_error_without_http(self, patch_http):
        _client, factory = patch_http([])

        result = await call(queue_name="QUEUE-A", dispatched_date_from="not-a-date")

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()


class TestTicketQueueHappyPath:
    async def test_success_maps_count_and_filters_ticket_fields(self, patch_http):
        resp_json = {
            "matchedCount": 1,
            "ticketList": [
                {
                    "ticketId": "T1",
                    "status": "OPEN",
                    "severity": "S2",
                    "priority": "P1",
                    "queueName": "QUEUE-A",
                    "unexpected_field": "should be dropped",
                }
            ],
        }
        client, _factory = patch_http([_resp(json_data=TOKEN_OK), _resp(json_data=resp_json)])

        result = await call(queue_name="QUEUE-A")

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"]["ticket_count"] == 1
        assert len(result["result"]["ticket_list"]) == 1
        record = result["result"]["ticket_list"][0]
        assert record["ticketId"] == "T1"
        assert record["status"] == "OPEN"
        assert "unexpected_field" not in record
        # The queue name is passed as a request param (guards against injection).
        get_call = next(c for c in client.calls if c[0] == "get")
        assert get_call[2]["params"]["queueName"] == "QUEUE-A"

    async def test_optional_date_filters_are_forwarded_as_params(self, patch_http):
        client, _factory = patch_http(
            [_resp(json_data=TOKEN_OK), _resp(json_data={"matchedCount": 0, "ticketList": []})]
        )

        result = await call(
            queue_name="QUEUE-A",
            dispatched_date_from="2026-01-01T00:00:00Z",
            modified_date_to="2026-02-01T00:00:00Z",
        )

        assert result["success"] is True
        assert result["result"]["ticket_count"] == 0
        assert result["result"]["ticket_list"] == []
        get_call = next(c for c in client.calls if c[0] == "get")
        params = get_call[2]["params"]
        assert params["dispatchedDateFrom"] == "2026-01-01T00:00:00Z"
        assert params["modifiedDateTo"] == "2026-02-01T00:00:00Z"


class TestTicketQueueFailures:
    async def test_oauth_401_returns_authentication_error(self, patch_http):
        patch_http([_resp(status_code=401, raise_status=True)])

        result = await call(queue_name="QUEUE-A")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_network_error_returns_connection_error(self, patch_http):
        patch_http([httpx.ConnectError("boom")])

        result = await call(queue_name="QUEUE-A")

        assert result["error"]["type"] == "ConnectionError"

    async def test_missing_access_token_returns_authentication_error(self, patch_http):
        patch_http([_resp(json_data={})])

        result = await call(queue_name="QUEUE-A")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_ticket_header_401_returns_authentication_error(self, patch_http):
        patch_http(
            [_resp(json_data=TOKEN_OK), _resp(status_code=401, raise_status=True)]
        )

        result = await call(queue_name="QUEUE-A")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_ticket_header_network_error_returns_connection_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), httpx.ConnectError("boom")])

        result = await call(queue_name="QUEUE-A")

        assert result["error"]["type"] == "ConnectionError"
