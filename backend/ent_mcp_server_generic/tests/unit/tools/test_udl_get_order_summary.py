"""Unit tests for src/tools/udl_get_order_summary.py.

Covers the pure extraction/normalization helpers (no mocking) and the async
tool with a fully mocked HTTP client.
"""
from unittest.mock import MagicMock

import httpx
import pytest

import src.tools.udl_get_order_summary as udl_module
from src.tools.udl_get_order_summary import (
    tool as udl_tool,
    _first_non_empty,
    normalize_contacts,
    extract_order_summary_data,
)

pytestmark = [pytest.mark.unit, pytest.mark.http]

MODULE_PATH = "src.tools.udl_get_order_summary"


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
    def _apply(queue, credential="cred"):
        client = FakeClient(queue)
        factory = MagicMock(return_value=client)
        monkeypatch.setattr(udl_module, "get_async_http_client", factory)
        monkeypatch.setattr(udl_module, "get_credential", lambda *_a, **_k: credential)
        return client, factory

    return _apply


TOKEN_OK = {"access_token": "tok"}


async def call(**kwargs):
    return await udl_tool(**kwargs)


# ---------------------------------------------------------------------------
# Pure helpers
# ---------------------------------------------------------------------------
class TestPureHelpers:
    def test_first_non_empty_skips_blanks(self):
        assert _first_non_empty(None, "", "  ", "value") == "value"

    def test_first_non_empty_returns_empty_when_all_blank(self):
        assert _first_non_empty(None, "", "   ") == ""

    def test_first_non_empty_stringifies_numbers(self):
        assert _first_non_empty(None, "", 42) == "42"

    def test_normalize_contacts_non_list_returns_empty(self):
        assert normalize_contacts("nope") == []

    def test_normalize_contacts_main_customer_uses_to_method(self):
        contacts = [
            {
                "roleName": ["Main Customer"],
                "firstName": "Ann",
                "lastName": "Lee",
                "emailAddress": "ann@example.com",
            }
        ]
        result = normalize_contacts(contacts)
        assert len(result) == 1
        assert result[0]["firstName"] == "Ann"
        assert result[0]["methods"][0]["subType"] == "TO"

    def test_extract_unwraps_result_envelope_and_reads_order(self):
        data = {"result": [{"order": {"orderNbr": "ORD9", "contacts": []}}]}
        extracted = extract_order_summary_data(data)
        assert extracted["orderNumber"] == "ORD9"
        assert extracted["contacts"] == []
        assert extracted["details"] == [{"items": [], "name": "services"}]


# ---------------------------------------------------------------------------
# Async tool
# ---------------------------------------------------------------------------
class TestUdlValidation:
    @pytest.mark.parametrize(
        "service_order_nbr",
        [
            "",           # empty
            "abc",        # non-digit
            "1" * 26,     # exceeds MAX_ORDER_ID_LEN (25)
        ],
    )
    async def test_invalid_input_returns_validation_error_without_http(
        self, patch_http, service_order_nbr
    ):
        _client, factory = patch_http([])

        result = await call(service_order_nbr=service_order_nbr)

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()


class TestUdlHappyPath:
    async def test_success_populates_order_summary(self, patch_http):
        payload = {
            "order": {"orderNbr": "ORD1", "contacts": []},
            "serviceComponents": [],
            "locations": [],
        }
        client, _factory = patch_http([_resp(json_data=TOKEN_OK), _resp(json_data=payload)])

        result = await call(service_order_nbr="123456")

        assert result["success"] is True
        assert result["error"] is None
        assert result["orderNumber"] == "ORD1"
        assert result["contacts"] == []
        assert result["details"] == [{"items": [], "name": "services"}]
        # The service order number is forwarded in the form data.
        post_call = client.calls[1]
        assert "123456" in post_call[2]["data"]["q"]
        assert client.closed is True


class TestUdlFailures:
    async def test_missing_credentials_returns_authentication_error(self, patch_http):
        _client, _factory = patch_http([], credential="")

        result = await call(service_order_nbr="123456")

        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_401_returns_authentication_error(self, patch_http):
        patch_http([_resp(status_code=401, raise_status=True)])

        result = await call(service_order_nbr="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_network_error_returns_connection_error(self, patch_http):
        patch_http([httpx.ConnectError("boom")])

        result = await call(service_order_nbr="123456")

        assert result["error"]["type"] == "ConnectionError"

    async def test_missing_access_token_returns_authentication_error(self, patch_http):
        patch_http([_resp(json_data={})])

        result = await call(service_order_nbr="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_invalid_json_returns_query_error(self, patch_http):
        bad = _resp()
        bad.json = MagicMock(side_effect=ValueError("not json"))
        patch_http([bad])

        result = await call(service_order_nbr="123456")

        assert result["error"]["type"] == "QueryError"

    async def test_order_summary_401_returns_authentication_error(self, patch_http):
        patch_http(
            [_resp(json_data=TOKEN_OK), _resp(status_code=401, raise_status=True)]
        )

        result = await call(service_order_nbr="123456")

        assert result["error"]["type"] == "AuthenticationError"

    async def test_order_summary_network_error_returns_connection_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), httpx.ConnectError("boom")])

        result = await call(service_order_nbr="123456")

        assert result["error"]["type"] == "ConnectionError"
