"""Unit tests for src/tools/sdp_get_order_details.py.

The SDP SOAP flow is fully mocked: OAuth token + SOAP call go through a fake
async client, and credentials are stubbed.
"""
from unittest.mock import MagicMock

import httpx
import pytest

import src.tools.sdp_get_order_details as sdp_module
from src.tools.sdp_get_order_details import tool as sdp_tool

pytestmark = [pytest.mark.unit, pytest.mark.http]

MODULE_PATH = "src.tools.sdp_get_order_details"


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

SOAP_WITH_ID = (
    '<root xmlns:n1="http://www.qwest.com/XMLSchema">'
    "<n1:CoreSalesOrderId>555</n1:CoreSalesOrderId></root>"
)
SOAP_NO_ID = '<root xmlns:n1="http://www.qwest.com/XMLSchema"></root>'


async def call(**kwargs):
    return await sdp_tool(**kwargs)


class TestSdpOrderDetailsValidation:
    @pytest.mark.parametrize(
        "request_id",
        [
            "",           # empty
            "abc",        # non-digit
            "1" * 26,     # exceeds MAX_ORDER_ID_LEN (25)
        ],
    )
    async def test_invalid_input_returns_validation_error_without_http(
        self, patch_http, request_id
    ):
        _client, factory = patch_http([])

        result = await call(request_id=request_id)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()


class TestSdpOrderDetailsHappyPath:
    async def test_success_extracts_core_sales_order_id_and_sends_request_id(self, patch_http):
        client, _factory = patch_http(
            [_resp(json_data=TOKEN_OK), _resp(text=SOAP_WITH_ID)]
        )

        result = await call(request_id="123456")

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == "555"
        # The SOAP payload carries the request id (guards the request shape).
        soap_call = client.calls[1]
        assert "123456" in soap_call[2]["data"]
        assert soap_call[2]["headers"]["Authorization"] == "Bearer tok"
        assert client.closed is True

    async def test_missing_element_returns_success_with_none(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(text=SOAP_NO_ID)])

        result = await call(request_id="123456")

        assert result["success"] is True
        assert result["result"] is None

    async def test_malformed_xml_returns_success_with_none(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(text="<not valid xml")])

        result = await call(request_id="123456")

        assert result["success"] is True
        assert result["result"] is None


class TestSdpOrderDetailsFailures:
    async def test_oauth_401_returns_authentication_error(self, patch_http):
        patch_http([_resp(status_code=401, raise_status=True)])

        result = await call(request_id="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_network_error_returns_connection_error(self, patch_http):
        patch_http([httpx.ConnectError("boom")])

        result = await call(request_id="123456")

        assert result["error"]["type"] == "ConnectionError"

    async def test_oauth_500_returns_connection_error(self, patch_http):
        patch_http([_resp(status_code=500, raise_status=True)])

        result = await call(request_id="123456")

        assert result["error"]["type"] == "ConnectionError"

    async def test_missing_access_token_returns_authentication_error(self, patch_http):
        patch_http([_resp(json_data={})])

        result = await call(request_id="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_invalid_json_returns_query_error(self, patch_http):
        bad = _resp()
        bad.json = MagicMock(side_effect=ValueError("not json"))
        patch_http([bad])

        result = await call(request_id="123456")

        assert result["error"]["type"] == "QueryError"

    async def test_soap_401_returns_authentication_error(self, patch_http):
        patch_http(
            [_resp(json_data=TOKEN_OK), _resp(status_code=401, raise_status=True)]
        )

        result = await call(request_id="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_soap_network_error_returns_connection_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), httpx.ConnectError("boom")])

        result = await call(request_id="123456")

        assert result["error"]["type"] == "ConnectionError"
