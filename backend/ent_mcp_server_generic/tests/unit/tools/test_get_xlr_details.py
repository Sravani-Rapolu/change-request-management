"""Unit tests for src.tools.get_xlr_details.

httpx.AsyncClient is fully mocked; no live network access. Tests cover batch
processing of service IDs in list format.
"""
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

import src.tools.get_xlr_details as xlr_module
from src.tools.get_xlr_details import tool as xlr_tool

pytestmark = [pytest.mark.unit, pytest.mark.http]

TOKEN = {"access_token": "test-token", "expires_in": 3600}
PATH_RESPONSE = {"paths": [{"pathName": "PATH-001"}]}
LAYOUT_RESPONSE = {
    "pathName": "PATH-001",
    "elements": [
        {"elementSequence": 1, "elementType": "1", "commentText": "no ecckt here"},
        {"elementSequence": 2, "elementType": "P", "channelPathEcckt": "ECCKT-123"},
    ],
}
PRO_CHANNELS_RESPONSE = {
    "channels": [
        {
            "channelName": "CH-001",
            "parentPathName": "PATH-001",
            "bandwidth": "100M",
            "status": "Consumed",
            "extra_field": "should_be_filtered",
        },
        {
            "channelName": "CH-002",
            "parentPathName": "PATH-001",
            "bandwidth": "50M",
            "status": "Available",
            "extra_field": "should_be_filtered",
        },
        {
            "channelName": "CH-003",
            "parentPathName": "PATH-001",
            "bandwidth": "200M",
            "status": "Consumed",
            "extra_field": "should_be_filtered",
        },
    ]
}


async def call(service_ids):
    """Call the tool with a list of service IDs."""
    fn = getattr(xlr_tool, "fn", xlr_tool)
    return await fn(service_ids)


def _response(json_data, status_code=200, content=b"{}"):
    """Create a mock httpx response."""
    response = MagicMock()
    response.status_code = status_code
    response.json = MagicMock(return_value=json_data)
    response.content = content
    response.raise_for_status = MagicMock()
    if status_code >= 400:
        request = httpx.Request("GET", "http://test")
        http_response = httpx.Response(status_code, request=request)
        response.raise_for_status = MagicMock(
            side_effect=httpx.HTTPStatusError("http error", request=request, response=http_response)
        )
    return response


class FakeClient:
    """Fake httpx.AsyncClient for testing."""

    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []
        self.closed = False

    async def post(self, url, **kwargs):
        self.calls.append(("post", url, kwargs))
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    async def get(self, url, **kwargs):
        self.calls.append(("get", url, kwargs))
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    async def aclose(self):
        self.closed = True


@pytest.fixture
def patch_client(monkeypatch):
    def _apply(responses, creds=("client-id", "client-secret"), service_username="service-account-user"):
        client = FakeClient(responses)
        monkeypatch.setattr(xlr_module, "get_async_http_client", MagicMock(return_value=client))
        cred_iter = iter(creds)
        monkeypatch.setattr(xlr_module, "get_credential", lambda *_a, **_k: next(cred_iter))
        
        # Mock get_service_credentials to return (username, password)
        async def mock_get_service_credentials(*_a, **_k):
            return (service_username, "service-password")
        monkeypatch.setattr(xlr_module, "get_service_credentials", mock_get_service_credentials)
        return client

    return _apply


@pytest.fixture
def patch_config_dev(monkeypatch):
    """Mock get_tool_config to return development environment config for XLR."""
    import importlib
    
    dev_config = {
        "api": {
            "user_secret_name": "INVENTORY-CONSUMER-KEY",
            "password_secret_name": "INVENTORY-CONSUMER-SECRET",
            "timeout": 30,
            "host": "transport-dev1.inventory.idc1.level3.com",
            "token_url": "https://api-test1.test.intranet/oauth/token?grant_type=client_credentials",
            "path_api_url": "https://transport-dev1.inventory.idc1.level3.com/Inventory/v2/Transport/path",
            "param_name": "piid",
            "path_layout_report_url": "https://transport-dev1.inventory.idc1.level3.com/Inventory/v2/Transport/pathLayoutReport",
            "pro_channels_url": "https://api.corp.intranet/Inventory/v3/Transport/path",
        }
    }
    monkeypatch.setattr(xlr_module, "get_tool_config", MagicMock(return_value=dev_config))
    monkeypatch.setattr(xlr_module, "_CFG", dev_config)
    return dev_config


class TestValidation:
    @pytest.mark.parametrize("bad_service_id", ["", "   ", "abc def", "id@123", "id#123", "x" * 39])
    async def test_invalid_format_service_id_rejected(self, patch_client, bad_service_id):
        client = patch_client([])

        result = await call([bad_service_id])

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert client.calls == []

    async def test_service_id_non_string_rejected(self, patch_client):
        client = patch_client([])

        result = await call([123])

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert client.calls == []

    async def test_empty_list_rejected(self, patch_client):
        """Empty list should fail validation."""
        client = patch_client([])

        result = await call([])

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert client.calls == []

    async def test_batch_size_exceeds_max_rejected(self, patch_client):
        """List exceeding max batch size (100) should fail validation."""
        client = patch_client([])
        too_many = [str(i) for i in range(1, 102)]  # IDs "1"-"101" = 101 IDs

        result = await call(too_many)

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert "100" in result["error"]["message"]
        assert client.calls == []

    async def test_list_with_invalid_format_element_rejected(self, patch_client):
        """List containing an element with invalid characters should fail validation."""
        client = patch_client([])

        result = await call(["12345", "BAD ID!", "67890"])

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert client.calls == []

    async def test_list_with_invalid_id_element_rejected(self, patch_client):
        """List with any invalid (non-positive) ID should fail validation."""
        client = patch_client([])

        result = await call([12345, -1, 67890])

        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert client.calls == []


# ===== OAUTH TOKEN ERROR CASES =====


class TestOAuthFailures:
    async def test_oauth_timeout_returns_connection_error(self, patch_client):
        patch_client([httpx.TimeoutException("timed out")])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["error"]["type"] == "ConnectionError"

    async def test_oauth_network_error_returns_connection_error(self, patch_client):
        patch_client([httpx.ConnectError("network down")])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["error"]["type"] == "ConnectionError"

    @pytest.mark.parametrize("status_code", [401, 403])
    async def test_oauth_401_403_returns_authentication_error(self, patch_client, status_code):
        patch_client([_response({}, status_code=status_code)])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_500_returns_connection_error(self, patch_client):
        patch_client([_response({}, status_code=500)])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["error"]["type"] == "ConnectionError"

    async def test_oauth_missing_access_token_returns_authentication_error(self, patch_client):
        patch_client([_response({"expires_in": 3600})])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["error"]["type"] == "AuthenticationError"

    async def test_oauth_invalid_json_returns_query_error(self, patch_client):
        bad = _response({})
        bad.json = MagicMock(side_effect=ValueError("not json"))
        patch_client([bad])

        result = await call(["12345"])

        assert result["success"] is False
        assert result["error"]["type"] == "QueryError"


# ===== PATH API CASES =====


class TestPathApi:
    async def test_path_api_timeout_returns_connection_error(self, patch_client):
        patch_client([_response(TOKEN), httpx.TimeoutException("path timeout")])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_path_api_network_error_returns_connection_error(self, patch_client):
        patch_client([_response(TOKEN), httpx.ConnectError("network down")])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_path_api_401_returns_authentication_error(self, patch_client):
        patch_client([_response(TOKEN), _response({}, status_code=401)])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "AuthenticationError"

    async def test_path_api_404_returns_success_with_no_path(self, patch_client):
        patch_client([_response(TOKEN), _response({}, status_code=404)])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"][0] == {"service_id": "12345", "path_name": None, "channelPathEcckt": None, "pro_channels": None}
        assert result["summary"]["succeeded"] == 1
        assert result["summary"]["failed"] == 0

    async def test_path_api_500_returns_connection_error(self, patch_client):
        patch_client([_response(TOKEN), _response({}, status_code=500)])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_path_api_empty_response_returns_success_with_no_path(self, patch_client):
        patch_client([_response(TOKEN), _response(None, content=b"")])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0] == {"service_id": "12345", "path_name": None, "channelPathEcckt": None, "pro_channels": None}

    async def test_path_api_empty_paths_list_returns_success_with_no_path(self, patch_client):
        patch_client([_response(TOKEN), _response({"paths": []})])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0] == {"service_id": "12345", "path_name": None, "channelPathEcckt": None, "pro_channels": None}

    async def test_path_api_whitespace_only_pathname_returns_no_path(self, patch_client):
        patch_client([_response(TOKEN), _response({"paths": [{"pathName": "   "}]})])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0] == {"service_id": "12345", "path_name": None, "channelPathEcckt": None, "pro_channels": None}

    async def test_path_api_bare_list_response_used(self, patch_client):
        patch_client(
            [_response(TOKEN), _response([{"pathName": "PATH-LIST"}]), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["path_name"] == "PATH-LIST"

    async def test_path_api_bare_dict_response_used(self, patch_client):
        patch_client(
            [_response(TOKEN), _response({"pathName": "PATH-DICT"}), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["path_name"] == "PATH-DICT"

    async def test_path_query_params_include_piid(self, patch_client, patch_config_dev):
        client = patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        await call(["12345"])

        path_call = client.calls[1]
        assert "piid=12345" in path_call[1]
        assert "includeDisconnectedPathsSearch=true" in path_call[1]


# ===== LAYOUT API CASES =====


class TestLayoutApi:
    async def test_layout_api_timeout_returns_connection_error(self, patch_client):
        patch_client([_response(TOKEN), _response(PATH_RESPONSE), httpx.TimeoutException("timeout")])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_layout_api_network_error_returns_connection_error(self, patch_client):
        patch_client([_response(TOKEN), _response(PATH_RESPONSE), httpx.ConnectError("down")])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_layout_api_401_returns_authentication_error(self, patch_client):
        patch_client([_response(TOKEN), _response(PATH_RESPONSE), _response({}, status_code=401)])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "AuthenticationError"

    async def test_layout_api_pathname_used_as_query_param(self, patch_client):
        client = patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        await call(["12345"])

        layout_call = client.calls[2]
        assert "pathName=PATH-001" in layout_call[1]

    async def test_layout_without_channel_path_ecckt_returns_none(self, patch_client):
        patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response({"other_field": "x"}), _response(PRO_CHANNELS_RESPONSE)]
        )

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["channelPathEcckt"] is None

    async def test_multiple_element_ecckts_are_joined_and_deduplicated(self, patch_client):
        layout = {
            "elements": [
                {"elementSequence": 1, "elementType": "1"},
                {"elementSequence": 2, "channelPathEcckt": "KS/KXFN/718839/LVLC"},
                {"elementSequence": 3, "channelPathEcckt": "00/VLXX/718998/LVLC"},
                {"elementSequence": 4, "channelPathEcckt": "KS/KXFN/718839/LVLC"},
            ]
        }
        patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(layout), _response(PRO_CHANNELS_RESPONSE)]
        )

        result = await call(["12345"])

        assert result["result"][0]["channelPathEcckt"] == "KS/KXFN/718839/LVLC, 00/VLXX/718998/LVLC"


# ===== HAPPY PATH =====


class TestHappyPath:
    async def test_successful_call_returns_ecckt(self, patch_client):
        patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        result = await call(["12345"])

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == [
            {
                "service_id": "12345",
                "path_name": "PATH-001",
                "channelPathEcckt": "ECCKT-123",
                "pro_channels": [
                    {"channelName": "CH-001", "parentPathName": "PATH-001", "bandwidth": "100M", "status": "Consumed"},
                    {"channelName": "CH-003", "parentPathName": "PATH-001", "bandwidth": "200M", "status": "Consumed"},
                ]
            }
        ]
        assert result["summary"]["total"] == 1
        assert result["summary"]["succeeded"] == 1
        assert result["summary"]["failed"] == 0

    async def test_ecckt_format_service_id_accepted(self, patch_client):
        """ECCKT/circuit-style service IDs should be accepted and processed."""
        client = patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        result = await call(["BDSS3485,00/VLXX/687608/LVLC"])

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"] == [
            {
                "service_id": "BDSS3485,00/VLXX/687608/LVLC",
                "path_name": "PATH-001",
                "channelPathEcckt": "ECCKT-123",
                "pro_channels": [
                    {"channelName": "CH-001", "parentPathName": "PATH-001", "bandwidth": "100M", "status": "Consumed"},
                    {"channelName": "CH-003", "parentPathName": "PATH-001", "bandwidth": "200M", "status": "Consumed"},
                ],
            }
        ]
        assert result["summary"]["succeeded"] == 1
        assert client.calls

    async def test_basic_auth_header_sent_for_token_request(self, patch_client):
        import base64

        client = patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)],
            creds=("my-id", "my-secret"),
        )

        await call(["12345"])

        token_call = client.calls[0]
        expected = base64.b64encode(b"my-id:my-secret").decode()
        assert token_call[2]["headers"]["Authorization"] == f"Basic {expected}"

    async def test_bearer_token_sent_to_downstream_apis(self, patch_client):
        client = patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        await call(["12345"])

        assert client.calls[1][2]["headers"]["Authorization"] == "Bearer test-token"
        assert client.calls[2][2]["headers"]["Authorization"] == "Bearer test-token"
        assert client.calls[3][2]["headers"]["Authorization"] == "Bearer test-token"

    async def test_client_is_closed_after_success(self, patch_client):
        client = patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        await call(["12345"])

        assert client.closed is True

    async def test_client_is_closed_after_failure(self, patch_client):
        client = patch_client([httpx.ConnectError("boom")])

        await call(["12345"])

        assert client.closed is True

    async def test_fresh_client_created_per_call(self, patch_client, monkeypatch):
        client_factory = MagicMock(
            return_value=FakeClient(
                [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
            )
        )
        monkeypatch.setattr(xlr_module, "get_async_http_client", client_factory)
        monkeypatch.setattr(xlr_module, "get_credential", lambda *_a, **_k: "cred")
        
        async def mock_get_service_credentials(*_a, **_k):
            return ("service-user", "service-pwd")
        monkeypatch.setattr(xlr_module, "get_service_credentials", mock_get_service_credentials)

        await call(["12345"])

        client_factory.return_value.responses = [
            _response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)
        ]
        await call(["67890"])

        # AsyncClient is instantiated fresh for each call (no token caching).
        assert client_factory.call_count == 2


# ===== BATCH PROCESSING TESTS =====


class TestBatchProcessing:
    """Test batch processing with multiple service IDs."""

    async def test_list_with_single_id_succeeds(self, patch_client):
        """Single ID in list should work like numeric input."""
        patch_client(
            [_response(TOKEN), _response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)]
        )

        result = await call(["12345"])

        assert result["success"] is True
        assert len(result["result"]) == 1
        assert result["result"][0]["service_id"] == "12345"
        assert result["result"][0]["path_name"] == "PATH-001"
        assert result["summary"]["total"] == 1
        assert result["summary"]["succeeded"] == 1

    async def test_list_with_multiple_ids_all_succeed(self, patch_client):
        """Multiple IDs should all be processed with single OAuth token."""
        patch_client([
            _response(TOKEN),
            # 12345
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE),
            # 67890
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE),
            # 11111
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE),
        ])

        result = await call(["12345", "67890", "11111"])

        assert result["success"] is True
        assert len(result["result"]) == 3
        assert result["result"][0]["service_id"] == "12345"
        assert result["result"][1]["service_id"] == "67890"
        assert result["result"][2]["service_id"] == "11111"
        assert all(r["path_name"] == "PATH-001" for r in result["result"])
        assert result["summary"]["total"] == 3
        assert result["summary"]["succeeded"] == 3
        assert result["summary"]["failed"] == 0

    async def test_batch_with_mixed_success_and_failure(self, patch_client):
        """Partial failures should return all results with per-item error status."""
        patch_client([
            _response(TOKEN),
            # 12345 succeeds
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE),
            # 67890 fails on path API
            _response({}, status_code=404),
            # 11111 succeeds
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE),
        ])

        result = await call(["12345", "67890", "11111"])

        assert result["success"] is True
        assert len(result["result"]) == 3
        
        # 12345 succeeds
        assert result["result"][0]["service_id"] == "12345"
        assert result["result"][0]["path_name"] == "PATH-001"
        assert result["result"][0].get("success") != False
        
        # 67890 returns no path due to 404
        assert result["result"][1]["service_id"] == "67890"
        assert result["result"][1]["path_name"] is None
        assert result["result"][1]["channelPathEcckt"] is None
        assert result["result"][1]["pro_channels"] is None
        
        # 11111 succeeds
        assert result["result"][2]["service_id"] == "11111"
        assert result["result"][2]["path_name"] == "PATH-001"
        
        assert result["summary"]["total"] == 3
        assert result["summary"]["succeeded"] == 3
        assert result["summary"]["failed"] == 0

    async def test_batch_with_api_failure_continues_processing(self, patch_client):
        """API failure on one ID should not stop processing others."""
        patch_client([
            _response(TOKEN),
            # 12345 fails on layout API
            _response(PATH_RESPONSE),
            _response({}, status_code=500),
            # 67890 succeeds
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE),
        ])

        result = await call(["12345", "67890"])

        assert result["success"] is True
        assert len(result["result"]) == 2
        
        # 12345 returns per-item error
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"
        
        # 67890 still succeeds
        assert result["result"][1]["path_name"] == "PATH-001"
        
        assert result["summary"]["total"] == 2
        assert result["summary"]["succeeded"] == 1
        assert result["summary"]["failed"] == 1

    async def test_oauth_token_obtained_once_for_batch(self, patch_client):
        """Only one OAuth token request for entire batch."""
        client = patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE),
        ])

        await call(["12345", "67890"])

        # First call should be token request
        assert client.calls[0][0] == "post"
        assert "oauth" in client.calls[0][1].lower()
        
        # All subsequent calls should be GET (no more POST for token)
        post_calls = [c for c in client.calls if c[0] == "post"]
        assert len(post_calls) == 1  # Only one OAuth token request

    async def test_batch_max_size_boundary(self, patch_client):
        """Test exactly at max batch size (100)."""
        ids = [str(i) for i in range(1, 101)]  # IDs "1"-"100"
        
        # Setup responses: 1 token + (100 * 3 API calls)
        responses = [_response(TOKEN)]
        for _ in range(100):
            responses.extend([_response(PATH_RESPONSE), _response(LAYOUT_RESPONSE), _response(PRO_CHANNELS_RESPONSE)])
        
        patch_client(responses)

        result = await call(ids)

        assert result["success"] is True
        assert result["summary"]["total"] == 100
        assert result["summary"]["succeeded"] == 100


# ===== PRO CHANNELS API CASES =====


class TestProChannelsApi:
    """Test Pro Channels API integration and error handling."""

    async def test_pro_channels_with_non_empty_channels_list(self, patch_client):
        """Pro Channels should filter by status=Consumed and include only required fields."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE)
        ])

        result = await call(["12345"])

        assert result["success"] is True
        pro_channels = result["result"][0]["pro_channels"]
        assert pro_channels is not None
        assert len(pro_channels) == 2  # Only 2 channels have status="Consumed"
        
        # Verify only required fields are present
        for channel in pro_channels:
            assert set(channel.keys()) == {"channelName", "parentPathName", "bandwidth", "status"}
        
        # Verify correct channels are returned (those with Consumed status)
        channel_names = {ch["channelName"] for ch in pro_channels}
        assert channel_names == {"CH-001", "CH-003"}
        
        # Verify extra_field is not included
        for channel in pro_channels:
            assert "extra_field" not in channel

    async def test_pro_channels_filters_non_consumed_status(self, patch_client):
        """Pro Channels should exclude channels with status != Consumed."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response({
                "channels": [
                    {"channelName": "CH-1", "status": "Available", "bandwidth": "100M", "parentPathName": "PATH-001"},
                    {"channelName": "CH-2", "status": "Reserved", "bandwidth": "50M", "parentPathName": "PATH-001"},
                    {"channelName": "CH-3", "status": "Pending", "bandwidth": "200M", "parentPathName": "PATH-001"},
                ]
            })
        ])

        result = await call(["12345"])

        assert result["success"] is True
        # All channels filtered out (no Consumed status)
        assert result["result"][0]["pro_channels"] is None

    async def test_pro_channels_with_empty_channels_list_returns_none(self, patch_client):
        """Pro Channels with empty channels list should return None."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response({"channels": []})
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["pro_channels"] is None

    async def test_pro_channels_missing_field_returns_none(self, patch_client):
        """Pro Channels response without channels field should return None."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response({"other_field": "value"})
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["pro_channels"] is None

    async def test_pro_channels_api_url_uses_path_name(self, patch_client):
        """Pro Channels API should use pathName query parameter."""
        client = patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE)
        ])

        await call(["12345"])

        pro_call = client.calls[3]
        assert "pathName=PATH-001" in pro_call[1]

    async def test_pro_channels_api_includes_x_username_header(self, patch_client):
        """Pro Channels API should include X-Username header."""
        client = patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response(PRO_CHANNELS_RESPONSE)
        ], service_username="test-user")

        await call(["12345"])

        pro_call = client.calls[3]
        assert pro_call[2]["headers"]["X-Username"] == "test-user"

    async def test_pro_channels_api_timeout_returns_connection_error(self, patch_client):
        """Pro Channels API timeout should return connection error."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            httpx.TimeoutException("pro channels timeout")
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_pro_channels_api_network_error_returns_connection_error(self, patch_client):
        """Pro Channels API network error should return connection error."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            httpx.ConnectError("pro channels network down")
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_pro_channels_api_401_returns_authentication_error(self, patch_client):
        """Pro Channels API 401 should return authentication error."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response({}, status_code=401)
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "AuthenticationError"

    async def test_pro_channels_api_500_returns_connection_error(self, patch_client):
        """Pro Channels API 500 should return connection error."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response({}, status_code=500)
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_pro_channels_api_404_returns_connection_error(self, patch_client):
        """Pro Channels API 404 should return connection error (no path means 404 earlier)."""
        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            _response({}, status_code=404)
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ConnectionError"

    async def test_pro_channels_api_invalid_json_returns_parse_error(self, patch_client):
        """Pro Channels API with invalid JSON should return ParseError and continue processing."""
        # Create a mock response that raises ValueError when .json() is called
        class BadJsonResponse:
            status_code = 200
            
            def raise_for_status(self):
                pass
            
            def json(self):
                raise ValueError("Invalid JSON: expected value")

        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            BadJsonResponse()
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ParseError"
        assert "json" in result["result"][0]["error"]["message"].lower()

    async def test_pro_channels_api_null_response_returns_parse_error(self, patch_client):
        """Pro Channels API with null JSON response should return ParseError."""
        class NullJsonResponse:
            status_code = 200
            
            def raise_for_status(self):
                pass
            
            def json(self):
                return None

        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            NullJsonResponse()
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ParseError"
        assert "not a valid JSON object" in result["result"][0]["error"]["message"]

    async def test_pro_channels_api_list_response_returns_parse_error(self, patch_client):
        """Pro Channels API with list JSON response (not object) should return ParseError."""
        class ListJsonResponse:
            status_code = 200
            
            def raise_for_status(self):
                pass
            
            def json(self):
                return [{"channelName": "CH-001"}]

        patch_client([
            _response(TOKEN),
            _response(PATH_RESPONSE),
            _response(LAYOUT_RESPONSE),
            ListJsonResponse()
        ])

        result = await call(["12345"])

        assert result["success"] is True
        assert result["result"][0]["success"] is False
        assert result["result"][0]["error"]["type"] == "ParseError"
        assert "not a valid JSON object" in result["result"][0]["error"]["message"]
