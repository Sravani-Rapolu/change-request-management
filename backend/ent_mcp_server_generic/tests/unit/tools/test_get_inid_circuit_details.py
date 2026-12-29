"""Unit tests for src/tools/get_inid_circuit_details.py.

HTTP is fully mocked: ``get_async_http_client`` is patched to return a fake
async client that serves queued responses, and ``get_credential`` is stubbed.
"""
from unittest.mock import MagicMock

import httpx
import pytest

import src.tools.get_inid_circuit_details as inid_module
from src.tools.get_inid_circuit_details import tool as inid_tool

pytestmark = [pytest.mark.unit, pytest.mark.http]

MODULE_PATH = "src.tools.get_inid_circuit_details"

TOKEN_OK = {"access_token": "test-bearer-token"}

# credentials are fetched in this order: client_id, client_secret, mesh_userid
DEFAULT_CREDS = ("client-id", "client-secret", "mesh-userid")

# raw MeshAPI-shaped circuit whose ProductInstID matches search_value=12345
_CIRCUIT_RAW = {
    "ProductInstID": "12345",
    "CircuitPIID": "12345",
    "InvStatus": "Active",
    "CircuitRole": "Parent",
    "CircuitClass": "MPLS",
    "ECCKT": "ECCKT123",
    "BusOrg": "2-CF5HNQ",
    "HybridCircuit": "HYBRID-CIRCUIT-ID",
}

CIRCUIT_RESULT = {"CircuitDetails": [_CIRCUIT_RAW]}

# Expected record with only the 8 extracted fields:
# hybrid_circuit, hybrid_circuit1, circuit_source_system, circuit_or_service,
# circuit_vendor, circuit_role, service_component_id, ecckt
_EXPECTED_RECORD = {
    "hybrid_circuit": "HYBRID-CIRCUIT-ID",
    "hybrid_circuit1": None,
    "circuit_source_system": None,
    "circuit_or_service": None,
    "circuit_vendor": None,
    "circuit_role": "Parent",
    "service_component_id": None,
    "ecckt": "ECCKT123",
}


def _resp(status_code=200, json_data=None, content=b"body", raise_status=False):
    resp = MagicMock(name="response")
    resp.status_code = status_code
    resp.json = MagicMock(return_value=json_data)
    resp.content = content
    resp.headers = {}
    if raise_status:
        req = httpx.Request("POST", "https://api.test")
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
    def _apply(queue, creds=DEFAULT_CREDS):
        client = FakeClient(queue)
        monkeypatch.setattr(inid_module, "get_async_http_client", MagicMock(return_value=client))
        cred_iter = iter(creds)
        monkeypatch.setattr(inid_module, "get_credential", lambda *_a, **_k: next(cred_iter))
        return client

    return _apply


async def call(service_ids):
    # FunctionTool (newer fastmcp) wraps the coroutine under .fn; plain functions are called directly.
    # service_ids must be a list of strings.
    fn = getattr(inid_tool, "fn", inid_tool)
    return await fn(service_ids)


# =============================================================================
# Input validation
# =============================================================================

class TestInidValidation:
    @pytest.mark.parametrize(
        "service_ids",
        [
            [""],           # empty string in list
            ["   "],        # whitespace only
            ["abc def"],    # contains space
            ["id@123"],     # invalid character
            ["x" * 39],     # exceeds max length
        ],
    )
    async def test_invalid_input_returns_validation_error_without_http(
        self, patch_http, service_ids
    ):
        client = patch_http([])

        result = await call(service_ids)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        assert result["error"]["message"]
        # No HTTP call should be made on invalid input.
        assert client.calls == []

    async def test_numeric_string_passes_validation(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(json_data=CIRCUIT_RESULT)])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["summary"]["total"] == 1

    async def test_ecckt_format_passes_validation(self, patch_http):
        """ECCKT/circuit-style service IDs should be accepted and processed."""
        client = patch_http([_resp(json_data=TOKEN_OK), _resp(json_data=CIRCUIT_RESULT)])

        result = await call(["BDSS3485,00/VLXX/687608/LVLC"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["service_id"] == "BDSS3485,00/VLXX/687608/LVLC"
        assert result["summary"]["total"] == 1
        assert client.calls


# =============================================================================
# Missing credentials
# =============================================================================

class TestInidCredentials:
    async def test_missing_client_id_returns_authentication_error(self, monkeypatch):
        monkeypatch.setattr(inid_module, "get_async_http_client", MagicMock(return_value=FakeClient([])))
        monkeypatch.setattr(inid_module, "get_credential", lambda *_a, **_k: None)

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "AuthenticationError"

    async def test_missing_client_secret_returns_authentication_error(self, monkeypatch):
        creds = iter(["client-id", None, "mesh-userid"])
        monkeypatch.setattr(inid_module, "get_async_http_client", MagicMock(return_value=FakeClient([])))
        monkeypatch.setattr(inid_module, "get_credential", lambda *_a, **_k: next(creds))

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "AuthenticationError"

    async def test_missing_mesh_userid_returns_authentication_error(self, monkeypatch):
        creds = iter(["client-id", "client-secret", None])
        monkeypatch.setattr(inid_module, "get_async_http_client", MagicMock(return_value=FakeClient([])))
        monkeypatch.setattr(inid_module, "get_credential", lambda *_a, **_k: next(creds))

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "AuthenticationError"


# =============================================================================
# OAuth token request failures
# =============================================================================

class TestInidOAuthFailures:
    async def test_oauth_timeout_returns_connection_error(self, patch_http):
        patch_http([httpx.TimeoutException("timed out")])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_oauth_network_error_returns_connection_error(self, patch_http):
        patch_http([httpx.ConnectError("network down")])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_oauth_401_returns_authentication_error(self, patch_http):
        patch_http([_resp(status_code=401, raise_status=True)])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_403_returns_authentication_error(self, patch_http):
        patch_http([_resp(status_code=403, raise_status=True)])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_500_returns_connection_error(self, patch_http):
        patch_http([_resp(status_code=500, raise_status=True)])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_oauth_missing_access_token_returns_authentication_error(self, patch_http):
        patch_http([_resp(json_data={"no_token_here": True})])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_invalid_json_returns_authentication_error(self, patch_http):
        bad = _resp()
        bad.json = MagicMock(side_effect=ValueError("not json"))
        patch_http([bad])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "AuthenticationError"


# =============================================================================
# MeshAPI call failures
# =============================================================================

class TestInidMeshAPIFailures:
    async def test_meshapi_timeout_returns_connection_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), httpx.TimeoutException("api timeout")])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_meshapi_network_error_returns_connection_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), httpx.ConnectError("api down")])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_meshapi_4xx_returns_query_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(status_code=400, raise_status=True)])

        result = await call(["12345"])
        
        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "QueryError"
        assert "400" in result["result"][0]["error"]["message"]

    async def test_meshapi_404_returns_query_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(status_code=404, raise_status=True)])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "QueryError"

    async def test_meshapi_500_returns_connection_error(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(status_code=500, raise_status=True)])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_meshapi_invalid_json_returns_query_error(self, patch_http):
        bad_resp = _resp()
        bad_resp.json = MagicMock(side_effect=ValueError("bad json"))
        patch_http([_resp(json_data=TOKEN_OK), bad_resp])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "QueryError"

    async def test_meshapi_empty_body_returns_success_with_none_result(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(content=b"")])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["service_id"] == "12345"
        assert result["result"][0]["records"] == []
        assert result["error"] is None

    async def test_meshapi_no_matching_circuit_returns_empty_list(self, patch_http):
        patch_http([_resp(json_data=TOKEN_OK), _resp(json_data={"CircuitDetails": []})])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["service_id"] == "12345"
        assert result["result"][0]["records"] == []
        assert result["error"] is None

    async def test_meshapi_returns_all_records_regardless_of_id_match(self, patch_http):
        non_matching = {**_CIRCUIT_RAW, "ProductInstID": "99999", "CircuitPIID": "99999"}
        patch_http([_resp(json_data=TOKEN_OK), _resp(json_data={"CircuitDetails": [non_matching]})])

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["service_id"] == "12345"
        assert len(result["result"][0]["records"]) == 1
        assert result["result"][0]["records"][0]["circuit_role"] == "Parent"


# =============================================================================
# Happy path
# =============================================================================

class TestInidHappyPath:
    async def test_successful_call_returns_normalized_record(self, patch_http):
        client = patch_http(
            [_resp(json_data=TOKEN_OK), _resp(json_data=CIRCUIT_RESULT)]
        )

        result = await call(["12345"])

        assert result["success"] is True
        assert result["error"] is None
        assert len(result["result"]) == 1
        assert result["result"][0]["service_id"] == "12345"
        assert result["result"][0]["records"] == [_EXPECTED_RECORD]
        # Key order 
        assert list(result["result"][0]["records"][0].keys()) == list(_EXPECTED_RECORD.keys())
        assert result["summary"]["total"] == 1
        assert result["summary"]["succeeded"] == 1
        assert result["summary"]["failed"] == 0

    async def test_bearer_token_sent_to_meshapi(self, patch_http):
        client = patch_http(
            [_resp(json_data=TOKEN_OK), _resp(json_data=CIRCUIT_RESULT)]
        )

        await call(["12345"])

        meshapi_call = client.calls[1]
        assert meshapi_call[2]["headers"]["Authorization"] == "Bearer test-bearer-token"

    async def test_request_body_contains_search_value_and_userid(self, patch_http):
        client = patch_http(
            [_resp(json_data=TOKEN_OK), _resp(json_data=CIRCUIT_RESULT)]
        )

        await call(["99999"])

        meshapi_call = client.calls[1]
        body = meshapi_call[2]["json"]
        assert body["SearchValue"] == "99999"
        assert body["Userid"] == "mesh-userid"

    async def test_client_is_closed_after_successful_call(self, patch_http):
        client = patch_http(
            [_resp(json_data=TOKEN_OK), _resp(json_data=CIRCUIT_RESULT)]
        )

        await call(["12345"])

        assert client.closed is True

    async def test_client_is_closed_after_failure(self, patch_http):
        client = patch_http([httpx.ConnectError("boom")])

        await call(["12345"])

        assert client.closed is True
