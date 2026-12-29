"""Unit tests for src/tools/sdp_submit_sales_order_disconnect.py.

The SDP SOAP disconnect flow is fully mocked; credentials are stubbed.
"""
from unittest.mock import MagicMock

import httpx
import pytest

import src.tools.sdp_submit_sales_order_disconnect as sdp_module
from src.tools.sdp_submit_sales_order_disconnect import tool as sdp_tool

pytestmark = [pytest.mark.unit, pytest.mark.http]

MODULE_PATH = "src.tools.sdp_submit_sales_order_disconnect"


def _resp(status_code=200, json_data=None, text="", raise_status=False):
    resp = MagicMock(name="response")
    resp.status_code = status_code
    resp.json = MagicMock(return_value=json_data)
    resp.text = text
    resp.headers = {}
    if raise_status:
        req = httpx.Request("POST", "https://svc.test")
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
        monkeypatch.setattr(sdp_module, "get_async_http_client", factory)
        monkeypatch.setattr(sdp_module, "get_credential", lambda *_a, **_k: "cred")
        return client, factory

    return _apply


TOKEN_OK = {"access_token": "tok"}

VALID_ARGS = dict(
    search_by="orderNumber",
    search_value="ABC123",
    customer_commit_date="2026-06-01",
    customer_requested_date="2026-06-15",
)


def _soap(request_id=None, error_code=None, error_message=None):
    body = ""
    if error_code is not None:
        body += f"<n1:errorCode>{error_code}</n1:errorCode>"
    if error_message is not None:
        body += f"<n1:errorMessage>{error_message}</n1:errorMessage>"
    if request_id is not None:
        body += f"<n1:requestId>{request_id}</n1:requestId>"
    return f'<root xmlns:n1="http://www.qwest.com/XMLSchema">{body}</root>'


async def call(**kwargs):
    return await sdp_tool(**kwargs)


class TestDisconnectValidation:
    @pytest.mark.parametrize(
        "overrides",
        [
            {"search_by": ""},                              # empty search_by
            {"search_by": "x" * 51},                        # search_by too long
            {"search_value": ""},                           # empty search_value
            {"search_value": "x" * 101},                    # search_value too long
            {"customer_commit_date": ""},                   # empty commit date
            {"customer_commit_date": "06/01/2026"},         # wrong commit date format
            {"customer_requested_date": ""},                # empty requested date
            {"customer_requested_date": "2026/06/15"},      # wrong requested date format
        ],
    )
    async def test_invalid_input_returns_validation_error_without_http(
        self, patch_http, overrides
    ):
        _client, factory = patch_http([])
        args = {**VALID_ARGS, **overrides}

        result = await call(**args)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()


class TestDisconnectHappyPath:
    async def test_success_returns_request_id_and_sends_payload(self, patch_http):
        client, _factory = patch_http(
            [_resp(json_data=TOKEN_OK), _resp(text=_soap(request_id="REQ1"))]
        )

        result = await call(**VALID_ARGS)

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == "REQ1"
        # Payload carries the (sanitized) search value and both dates.
        soap_call = client.calls[1]
        payload = soap_call[2]["content"]
        assert "ABC123" in payload
        assert "2026-06-01" in payload
        assert "2026-06-15" in payload
        assert client.closed is True

    async def test_error_code_zero_treated_as_success(self, patch_http):
        patch_http(
            [_resp(json_data=TOKEN_OK), _resp(text=_soap(request_id="REQ2", error_code="0"))]
        )

        result = await call(**VALID_ARGS)

        assert result["success"] is True
        assert result["result"] == "REQ2"

    async def test_pending_order_message_returned_as_success(self, patch_http):
        msg = "There is a pending order [242021862] on this service"
        patch_http(
            [_resp(json_data=TOKEN_OK), _resp(text=_soap(error_code="5", error_message=msg))]
        )

        result = await call(**VALID_ARGS)

        assert result["success"] is True
        assert result["result"] == msg


class TestDisconnectFailures:
    async def test_business_error_code_returns_query_error(self, patch_http):
        patch_http(
            [
                _resp(json_data=TOKEN_OK),
                _resp(text=_soap(error_code="99", error_message="Invalid account")),
            ]
        )

        result = await call(**VALID_ARGS)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "QueryError"
        assert result["error"]["message"] == "Invalid account"

    async def test_oauth_401_returns_authentication_error(self, patch_http):
        patch_http([_resp(status_code=401, raise_status=True)])

        result = await call(**VALID_ARGS)

        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_network_error_returns_connection_error(self, patch_http):
        patch_http([httpx.ConnectError("boom")])

        result = await call(**VALID_ARGS)

        assert result["error"]["type"] == "ConnectionError"

    async def test_missing_access_token_returns_authentication_error(self, patch_http):
        patch_http([_resp(json_data={})])

        result = await call(**VALID_ARGS)

        assert result["error"]["type"] == "AuthenticationError"

    async def test_soap_401_returns_authentication_error(self, patch_http):
        patch_http(
            [_resp(json_data=TOKEN_OK), _resp(status_code=401, raise_status=True)]
        )

        result = await call(**VALID_ARGS)

        assert result["error"]["type"] == "AuthenticationError"

    async def test_soap_network_error_returns_connection_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), httpx.ConnectError("boom")])

        result = await call(**VALID_ARGS)

        assert result["error"]["type"] == "ConnectionError"
