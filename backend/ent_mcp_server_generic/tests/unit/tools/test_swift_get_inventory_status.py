"""Unit tests for src/tools/swift_get_inventory_status.py.

HTTP is fully mocked via a fake async client; credentials are stubbed.
Tests cover validation, OAuth flow, inventory fetches, and error mapping.
"""
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

import src.tools.swift_get_inventory_status as swift_module
from src.tools.swift_get_inventory_status import tool as swift_tool

pytestmark = [pytest.mark.unit, pytest.mark.http]

MODULE_PATH = "src.tools.swift_get_inventory_status"


def _resp(status_code=200, json_data=None, text="", raise_status=False):
    """Helper to create a mock response."""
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
    """Fake async HTTP client that queues responses."""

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
    """Fixture to patch HTTP client and credentials."""
    def _apply(queue):
        client = FakeClient(queue)
        factory = MagicMock(return_value=client)
        monkeypatch.setattr(swift_module, "get_async_http_client", factory)
        monkeypatch.setattr(swift_module, "get_credential", lambda *_a, **_k: "cred")
        return client, factory

    return _apply


TOKEN_OK = {"access_token": "tok"}
INVENTORY_OK = {"inventoryStatus": "AVAILABLE"}


async def call(**kwargs):
    fn = getattr(swift_tool, "fn", swift_tool)
    return await fn(**kwargs)


# ===========================================================================
# Validation Tests
# ===========================================================================

class TestInventoryStatusValidation:
    """Input validation tests (no HTTP calls)."""

    @pytest.mark.parametrize(
        "bad_id",
        [
            "",                 # empty string
            "   ",              # whitespace only
            "abc",              # non-numeric
            "12.34",            # decimal
            "1e5",              # scientific notation
            "12-34",            # contains dash
            "0x1A",             # hex format
            "12<script>",       # injection attempt
        ],
    )
    async def test_invalid_product_package_id_rejected(self, patch_http, bad_id):
        """Non-numeric product package IDs must be rejected."""
        _client, factory = patch_http([])

        result = await call(product_package_ids=[bad_id])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()

    async def test_empty_product_package_ids_list_rejected(self, patch_http):
        """Empty list must be rejected."""
        _client, factory = patch_http([])

        result = await call(product_package_ids=[])

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()

    async def test_mixed_valid_invalid_ids_rejected(self, patch_http):
        """List with any invalid ID must be rejected (all-or-nothing)."""
        _client, factory = patch_http([])

        result = await call(product_package_ids=["123", "abc", "456"])

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        factory.assert_not_called()

    @pytest.mark.parametrize(
        "valid_id",
        [
            ["123456"],           # single ID
            ["446173146"],        # larger ID
            ["1", "2", "3"],      # multiple IDs
            ["000123"],           # leading zeros
            ["999999999999"],     # very large ID
        ],
    )
    async def test_valid_numeric_ids_pass_validation(self, patch_http, valid_id):
        """Valid numeric IDs must pass validation."""
        # Use mock OAuth and inventory responses
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            *[_resp(json_data=INVENTORY_OK) for _ in valid_id]
        ])

        result = await call(product_package_ids=valid_id)

        # Should reach HTTP layer (validation passed)
        assert len(client.calls) > 0


# ===========================================================================
# Happy Path Tests
# ===========================================================================

class TestInventoryStatusHappyPath:
    """Success scenarios with valid inputs and responses."""

    async def test_single_product_package_id_returns_success(self, patch_http):
        """A single valid ID should return success with inventory status."""
        resp_json = {"inventoryStatus": "AVAILABLE"}
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(json_data=resp_json)
        ])

        result = await call(product_package_ids=["446173146"])

        assert result["success"] is True
        assert result["error"] is None
        res = result["result"]
        assert "results" in res
        assert len(res["results"]) == 1
        assert res["results"][0]["product_package_id"] == "446173146"
        assert res["results"][0]["success"] is True
        assert res["results"][0]["inventoryStatus"] == "AVAILABLE"
        assert client.closed is True

    async def test_multiple_product_package_ids_returns_all_results(self, patch_http):
        """Multiple valid IDs should return results for each."""
        ids = ["123456", "789012"]
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(json_data={"inventoryStatus": "AVAILABLE"}),
            _resp(json_data={"inventoryStatus": "LIMITED"}),
        ])

        result = await call(product_package_ids=ids)

        assert result["success"] is True
        assert result["error"] is None
        results = result["result"]["results"]
        assert len(results) == 2
        assert results[0]["product_package_id"] == "123456"
        assert results[0]["success"] is True
        assert results[0]["inventoryStatus"] == "AVAILABLE"
        assert results[1]["product_package_id"] == "789012"
        assert results[1]["success"] is True
        assert results[1]["inventoryStatus"] == "LIMITED"

    async def test_inventory_status_null_in_response(self, patch_http):
        """When inventoryStatus is null, it should still be returned."""
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(json_data={"inventoryStatus": None}),
        ])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is True
        res = result["result"]["results"][0]
        assert res["inventoryStatus"] is None

    async def test_successful_item_has_success_field(self, patch_http):
        """Successful items must include the 'success' field set to True."""
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(json_data={"inventoryStatus": "AVAILABLE"}),
        ])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is True
        res = result["result"]["results"][0]
        assert res["success"] is True
        assert res["product_package_id"] == "123456"
        assert res["inventoryStatus"] == "AVAILABLE"


# ===========================================================================
# OAuth/Authentication Tests
# ===========================================================================

class TestOAuthFlow:
    """OAuth token acquisition and error handling."""

    async def test_oauth_success_calls_inventory_endpoint(self, patch_http):
        """Successful OAuth should proceed to inventory fetch."""
        client, _factory = patch_http([
            _resp(json_data={"access_token": "my_token"}),
            _resp(json_data=INVENTORY_OK),
        ])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is True
        # Verify OAuth call was made
        assert any("oauth/token" in str(call[1]) for call in client.calls)

    async def test_oauth_401_returns_authentication_error(self, patch_http):
        """OAuth 401 should return AuthenticationError."""
        patch_http([_resp(status_code=401, raise_status=True)])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_403_returns_authentication_error(self, patch_http):
        """OAuth 403 should return AuthenticationError."""
        patch_http([_resp(status_code=403, raise_status=True)])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_500_returns_connection_error(self, patch_http):
        """OAuth 500 (not 401/403) should return ConnectionError."""
        patch_http([_resp(status_code=500, raise_status=True)])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["error"]["type"] == "ConnectionError"

    async def test_oauth_network_error_returns_connection_error(self, patch_http):
        """Network error on OAuth should return ConnectionError."""
        patch_http([httpx.ConnectError("connection refused")])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["error"]["type"] == "ConnectionError"

    async def test_oauth_missing_access_token_returns_authentication_error(self, patch_http):
        """OAuth response without access_token should return AuthenticationError."""
        patch_http([_resp(json_data={})])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_invalid_json_returns_query_error(self, patch_http):
        """OAuth response with invalid JSON should return QueryError."""
        bad = _resp()
        bad.json = MagicMock(side_effect=ValueError("not json"))
        patch_http([bad])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["error"]["type"] == "QueryError"


# ===========================================================================
# Per-Item Error Handling (Inventory Fetch)
# ===========================================================================

class TestInventoryFetchFailures:
    """Errors on inventory fetch should be per-item, not top-level."""

    async def test_product_id_404_returns_per_item_error(self, patch_http):
        """404 on inventory fetch should be a per-item error, not top-level."""
        ids = ["123456", "999999999999"]
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(json_data=INVENTORY_OK),
            _resp(status_code=404, raise_status=True),
        ])

        result = await call(product_package_ids=ids)

        # Top level succeeds (partial results are OK)
        assert result["success"] is True
        assert result["error"] is None
        results = result["result"]["results"]
        assert len(results) == 2

        # First item succeeded
        assert results[0]["product_package_id"] == "123456"
        assert results[0]["inventoryStatus"] == "AVAILABLE"

        # Second item failed with QueryError
        assert results[1]["product_package_id"] == "999999999999"
        assert results[1]["error"]["type"] == "QueryError"
        assert "not found" in results[1]["error"]["message"].lower()

    async def test_product_id_401_returns_top_level_auth_error(self, patch_http):
        """401 on inventory fetch should be top-level AuthenticationError."""
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(status_code=401, raise_status=True),
        ])

        result = await call(product_package_ids=["123456"])

        # Top level fails
        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_product_id_403_returns_top_level_auth_error(self, patch_http):
        """403 on inventory fetch should be top-level AuthenticationError."""
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(status_code=403, raise_status=True),
        ])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_product_id_500_returns_per_item_error(self, patch_http):
        """500 on inventory fetch should be a per-item error."""
        ids = ["123456", "789012"]
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(status_code=500, raise_status=True),
            _resp(json_data=INVENTORY_OK),
        ])

        result = await call(product_package_ids=ids)

        assert result["success"] is True
        results = result["result"]["results"]

        # First item failed with QueryError
        assert results[0]["error"]["type"] == "QueryError"
        assert results[0]["success"] is False

        # Second item succeeded
        assert results[1]["product_package_id"] == "789012"
        assert results[1]["inventoryStatus"] == "AVAILABLE"

    async def test_product_id_network_error_returns_per_item_error(self, patch_http):
        """Network error on inventory fetch should be per-item ConnectionError."""
        ids = ["123456", "789012"]
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            httpx.ConnectError("connection refused"),
            _resp(json_data=INVENTORY_OK),
        ])

        result = await call(product_package_ids=ids)

        assert result["success"] is True
        results = result["result"]["results"]

        # First item failed with ConnectionError
        assert results[0]["product_package_id"] == "123456"
        assert results[0]["error"]["type"] == "ConnectionError"

        # Second item succeeded
        assert results[1]["inventoryStatus"] == "AVAILABLE"

    async def test_product_id_invalid_json_returns_per_item_error(self, patch_http):
        """Invalid JSON on inventory fetch should be per-item QueryError."""
        ids = ["123456"]
        bad = _resp()
        bad.json = MagicMock(side_effect=ValueError("not json"))
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            bad,
        ])

        result = await call(product_package_ids=ids)

        assert result["success"] is True
        item = result["result"]["results"][0]
        assert item["error"]["type"] == "QueryError"
        assert "invalid response" in item["error"]["message"].lower()

    async def test_product_id_non_dict_response_returns_per_item_error(self, patch_http):
        """Non-dict response should be per-item QueryError."""
        bad = _resp(json_data=["array", "not", "dict"])
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            bad,
        ])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is True
        item = result["result"]["results"][0]
        assert item["error"]["type"] == "QueryError"

    async def test_product_id_missing_inventory_status_key_returns_per_item_error(self, patch_http):
        """Response missing inventoryStatus key should be per-item QueryError."""
        bad = _resp(json_data={})
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            bad,
        ])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is True
        item = result["result"]["results"][0]
        assert item["success"] is False
        assert item["error"]["type"] == "QueryError"
        assert "invalid response" in item["error"]["message"].lower()


# ===========================================================================
# Credential Handling Tests
# ===========================================================================

class TestCredentials:
    """Credential initialization and error handling."""

    async def test_credential_error_returns_authentication_error(self, monkeypatch):
        """Failed credential retrieval should return AuthenticationError."""
        # Patch get_credential to raise
        def _fail(*args, **kwargs):
            raise Exception("secret not found")

        monkeypatch.setattr(swift_module, "get_credential", _fail)

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_credentials_used_in_oauth_header(self, patch_http):
        """Credentials should be encoded in OAuth header."""
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(json_data=INVENTORY_OK),
        ])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is True
        # Verify OAuth call had Authorization header
        post_calls = [c for c in client.calls if c[0] == "post"]
        assert len(post_calls) > 0
        oauth_call = post_calls[0]
        assert "headers" in oauth_call[2]
        assert "Authorization" in oauth_call[2]["headers"]
        # Should contain "Basic " not full credentials
        assert "Basic " in oauth_call[2]["headers"]["Authorization"]


# ===========================================================================
# Return Contract Tests
# ===========================================================================

class TestReturnContract:
    """Verify the tool always returns the expected contract."""

    async def test_validation_error_contract(self, patch_http):
        """ValidationError responses must have standard contract."""
        _client, _factory = patch_http([])

        result = await call(product_package_ids=[])

        assert isinstance(result, dict)
        assert "success" in result
        assert "result" in result
        assert "error" in result
        assert result["success"] is False
        assert result["result"] is None
        assert isinstance(result["error"], dict)
        assert "type" in result["error"]
        assert "message" in result["error"]

    async def test_success_contract(self, patch_http):
        """Success responses must have standard contract."""
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(json_data=INVENTORY_OK),
        ])

        result = await call(product_package_ids=["123456"])

        assert isinstance(result, dict)
        assert "success" in result
        assert "result" in result
        assert "error" in result
        assert result["success"] is True
        assert result["error"] is None
        assert isinstance(result["result"], dict)
        assert "results" in result["result"]
        assert isinstance(result["result"]["results"], list)

    async def test_error_response_contract(self, patch_http):
        """Error responses must have standard contract."""
        patch_http([httpx.ConnectError("boom")])

        result = await call(product_package_ids=["123456"])

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"] is not None
        assert "type" in result["error"]
        assert "message" in result["error"]


# ===========================================================================
# Integration Tests
# ===========================================================================

class TestIntegration:
    """Multi-step scenarios combining multiple features."""

    async def test_client_always_closed(self, patch_http):
        """HTTP client must be closed even on errors."""
        client, _factory = patch_http([httpx.ConnectError("boom")])

        result = await call(product_package_ids=["123456"])

        assert client.closed is True

    async def test_client_closed_on_validation_error(self, patch_http):
        """Client fixture should report closed=False for validation errors (never opened)."""
        client, _factory = patch_http([])

        result = await call(product_package_ids=[])

        # Client was never created for validation errors
        # (factory should not be called)
        assert client.closed is False

    async def test_mixed_success_and_failure_items(self, patch_http):
        """Results with mixed success and failure should be fully populated."""
        ids = ["123456", "999999999999", "789012"]
        client, _factory = patch_http([
            _resp(json_data=TOKEN_OK),
            _resp(json_data={"inventoryStatus": "AVAILABLE"}),
            _resp(status_code=404, raise_status=True),
            _resp(json_data={"inventoryStatus": "LIMITED"}),
        ])

        result = await call(product_package_ids=ids)

        assert result["success"] is True
        results = result["result"]["results"]
        assert len(results) == 3
        
        # First: success
        assert results[0]["product_package_id"] == "123456"
        assert results[0]["inventoryStatus"] == "AVAILABLE"
        
        # Second: 404 error
        assert results[1]["product_package_id"] == "999999999999"
        assert results[1]["error"]["type"] == "QueryError"
        
        # Third: success
        assert results[2]["product_package_id"] == "789012"
        assert results[2]["inventoryStatus"] == "LIMITED"
