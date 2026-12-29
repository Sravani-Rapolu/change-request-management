"""Tests for the SWIFT product-details MCP tool."""

from unittest.mock import MagicMock

import httpx
import pytest

import src.tools.swift_get_product_details as swift_module
from src.tools.swift_get_product_details import tool as swift_tool

pytestmark = [pytest.mark.unit, pytest.mark.http]


async def _invoke_tool(**kwargs):
    tool_function = getattr(swift_tool, "fn", swift_tool)
    return await tool_function(**kwargs)


def _response(status_code=200, json_data=None, invalid_json=False):
    response = MagicMock()
    response.status_code = status_code
    if invalid_json:
        response.json.side_effect = ValueError("invalid JSON")
    else:
        response.json.return_value = json_data
    if status_code >= 400:
        request = httpx.Request("GET", "https://customer.test")
        http_response = httpx.Response(status_code, request=request)
        response.raise_for_status.side_effect = httpx.HTTPStatusError(
            "HTTP error", request=request, response=http_response
        )
    return response


class FakeClient:
    def __init__(self, responses):
        self.responses = list(responses)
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
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


@pytest.fixture
def patch_dependencies(monkeypatch):
    def _patch(responses):
        client = FakeClient(responses)
        client_factory = MagicMock(return_value=client)
        monkeypatch.setattr(swift_module, "get_async_http_client", client_factory)

        credentials = {
            "OPSCONSOLE-CONSUMER-KEY": "oauth-key",
            "OPSCONSOLE-CONSUMER-SECRET": "oauth-secret",
        }
        credential = MagicMock(side_effect=lambda secret_name: credentials[secret_name])
        monkeypatch.setattr(swift_module, "get_credential", credential)
        client.credential = credential
        return client, client_factory

    return _patch


async def test_validation_rejects_empty_transaction_ids_without_http(patch_dependencies):
    _client, client_factory = patch_dependencies([])

    result = await _invoke_tool(transaction_ids=[])

    assert result["error"]["type"] == "ValidationError"
    client_factory.assert_not_called()


@pytest.mark.parametrize(
    "transaction_ids",
    [
        ["554298961", "T-1"],
        ["554298961", ""],
        ["554298961", 554298962],
        ["1 OR 1=1"],
    ],
)
async def test_validation_rejects_non_numeric_transaction_ids_without_http(
    patch_dependencies, transaction_ids
):
    _client, client_factory = patch_dependencies([])

    result = await _invoke_tool(transaction_ids=transaction_ids)

    assert result["success"] is False
    assert result["error"]["type"] == "ValidationError"
    assert "transaction_ids contains invalid value" in result["error"]["message"]
    client_factory.assert_not_called()


async def test_validation_rejects_too_many_transaction_ids_without_http(patch_dependencies):
    _client, client_factory = patch_dependencies([])

    result = await _invoke_tool(transaction_ids=[str(i) for i in range(101)])

    assert result["error"]["type"] == "ValidationError"
    client_factory.assert_not_called()


async def test_success_uses_opsconsole_oauth_and_api_key(patch_dependencies):
    payload = [
        {
            "productPackageId": "PP-123",
            "status": "Closed",
            "products": [
                {
                    "productInstanceId": "P-1",
                    "transactionId": "T-1",
                    "productPackageId": "PP-123",
                    "productName": "Internet",
                    "isParentProduct": True,
                    "accountNumber": "excluded",
                }
            ],
            "relatedProducts": [
                {
                    "relatedProductInstanceId": "RP-1",
                    "relatedProductName": "Related Internet",
                    "relationshipType": "excluded",
                }
            ],
        },
        {
            "productPackageId": "PP-124",
            "charges": [{"amount": 10}],
            "products": [
                {
                    "productInstanceId": "P-2",
                    "transactionId": "T-1",
                    "productPackageId": "PP-124",
                    "productName": "Voice",
                    "isParentProduct": False,
                    "productAttributes": [{"name": "excluded"}],
                }
            ],
            "relatedProducts": [
                {
                    "relatedProductInstanceId": "RP-2",
                    "relatedProductName": "Related Voice",
                    "transactionId": "excluded",
                }
            ],
        },
    ]
    client, _factory = patch_dependencies(
        [_response(json_data={"access_token": "token"}), _response(json_data=payload)]
    )

    result = await _invoke_tool(transaction_ids=["554298961"])

    assert result == {
        "success": True,
        "result": {
            "554298961": {
                "products": [
                    {
                        "productInstanceId": "P-1",
                        "transactionId": "T-1",
                        "productPackageId": "PP-123",
                        "productName": "Internet",
                        "isParentProduct": True,
                    },
                    {
                        "productInstanceId": "P-2",
                        "transactionId": "T-1",
                        "productPackageId": "PP-124",
                        "productName": "Voice",
                        "isParentProduct": False,
                    },
                ],
                "relatedProducts": [
                    {
                        "relatedProductInstanceId": "RP-1",
                        "relatedProductName": "Related Internet",
                    },
                    {
                        "relatedProductInstanceId": "RP-2",
                        "relatedProductName": "Related Voice",
                    },
                ],
                "kenanBanDetails": [],
            },
        },
        "error": None,
    }
    assert client.calls[0][0] == "post"
    assert client.calls[0][2]["headers"]["Authorization"].startswith("Basic ")
    assert client.calls[1][0] == "get"
    assert client.calls[1][1].endswith(
        "/Customer/v3/Ordering/transaction/554298961/productPackage"
    )
    assert client.calls[1][2]["headers"] == {
        "Accept": "application/json",
        "Authorization": "Bearer token",
    }
    assert client.calls[1][2]["params"] == {"api_key": "oauth-key"}
    assert [call.args[0] for call in client.credential.call_args_list] == [
        "OPSCONSOLE-CONSUMER-KEY",
        "OPSCONSOLE-CONSUMER-SECRET",
    ]
    assert client.closed is True

async def test_success_aggregates_multiple_transactions(patch_dependencies):
    first_payload = {
        "products": [{"productInstanceId": "P-1", "productName": "Internet"}],
        "relatedProducts": [],
    }
    second_payload = {
        "products": [{"productInstanceId": "P-2", "productName": "Voice"}],
        "relatedProducts": [],
    }
    client, _factory = patch_dependencies(
        [
            _response(json_data={"access_token": "token"}),
            _response(json_data=first_payload),
            _response(json_data=second_payload),
        ]
    )

    result = await _invoke_tool(transaction_ids=["554298961", "554298962"])

    assert result["success"] is True
    assert [product["productInstanceId"] for product in result["result"]["554298961"]["products"]] == [
        "P-1",
    ]
    assert [product["productInstanceId"] for product in result["result"]["554298962"]["products"]] == [
        "P-2",
    ]
    assert client.calls[1][1].endswith("/transaction/554298961/productPackage")
    assert client.calls[2][1].endswith("/transaction/554298962/productPackage")
    assert client.closed is True


@pytest.mark.parametrize("transaction_ids", ["554298961", "554298961, 554298962"])
async def test_validation_rejects_string_transaction_ids_without_http(
    patch_dependencies, transaction_ids
):
    _client, client_factory = patch_dependencies([])

    result = await _invoke_tool(transaction_ids=transaction_ids)

    assert result["success"] is False
    assert result["error"]["type"] == "ValidationError"
    assert "must be a list of strings" in result["error"]["message"]
    client_factory.assert_not_called()

@pytest.mark.parametrize("status_code", [401, 403])
async def test_api_auth_failures_are_mapped(patch_dependencies, status_code):
    client, _factory = patch_dependencies(
        [_response(json_data={"access_token": "token"}), _response(status_code=status_code)]
    )

    result = await _invoke_tool(transaction_ids=["554298961"])

    assert result["error"]["type"] == "AuthenticationError"
    assert client.closed is True


async def test_not_found_is_query_error(patch_dependencies):
    patch_dependencies(
        [_response(json_data={"access_token": "token"}), _response(status_code=404)]
    )

    result = await _invoke_tool(transaction_ids=["554298961"])

    assert result["error"]["type"] == "QueryError"


async def test_network_failure_is_connection_error(patch_dependencies):
    request = httpx.Request("GET", "https://customer.test")
    patch_dependencies(
        [_response(json_data={"access_token": "token"}), httpx.ConnectError("down", request=request)]
    )

    result = await _invoke_tool(transaction_ids=["554298961"])

    assert result["error"]["type"] == "ConnectionError"


async def test_invalid_json_is_query_error(patch_dependencies):
    patch_dependencies(
        [_response(json_data={"access_token": "token"}), _response(invalid_json=True)]
    )

    result = await _invoke_tool(transaction_ids=["554298961"])

    assert result["error"]["type"] == "QueryError"


async def test_extracts_kenan_ban_from_product_properties(patch_dependencies):
    payload = [
        {
            "productPackageId": "PP-100",
            "products": [
                {
                    "productInstanceId": "P-1",
                    "transactionId": "T-1",
                    "productPackageId": "PP-100",
                    "productName": "Internet",
                    "isParentProduct": True,
                    "productProperties": [
                        {"propertyName": "Kenan_BAN", "propertyValue": "BAN-001"},
                        {"propertyName": "OtherProp", "propertyValue": "value"},
                    ],
                }
            ],
            "relatedProducts": [],
        },
        {
            "productPackageId": "PP-101",
            "products": [
                {
                    "productInstanceId": "P-2",
                    "transactionId": "T-1",
                    "productPackageId": "PP-101",
                    "productName": "Voice",
                    "isParentProduct": False,
                    "productProperties": [
                        {"propertyName": "Kenan_BAN", "propertyValue": "BAN-002"},
                    ],
                },
                {
                    "productInstanceId": "P-3",
                    "transactionId": "T-1",
                    "productPackageId": "PP-101",
                    "productName": "Data",
                    "isParentProduct": False,
                    "productProperties": [
                        {"propertyName": "Kenan_BAN", "propertyValue": "BAN-003"},
                    ],
                },
            ],
            "relatedProducts": [],
        },
    ]
    client, _factory = patch_dependencies(
        [_response(json_data={"access_token": "token"}), _response(json_data=payload)]
    )

    result = await _invoke_tool(transaction_ids=["554298961"])

    assert result["success"] is True
    kenan_details = result["result"]["554298961"]["kenanBanDetails"]
    assert len(kenan_details) == 3
    assert kenan_details[0] == {"product_package_id": "PP-100", "kenan_ban": "BAN-001"}
    assert kenan_details[1] == {"product_package_id": "PP-101", "kenan_ban": "BAN-002"}
    assert kenan_details[2] == {"product_package_id": "PP-101", "kenan_ban": "BAN-003"}


async def test_handles_kenan_ban_null_value(patch_dependencies):
    payload = [
        {
            "productPackageId": "PP-200",
            "products": [
                {
                    "productInstanceId": "P-1",
                    "transactionId": "T-1",
                    "productPackageId": "PP-200",
                    "productName": "Internet",
                    "isParentProduct": True,
                    "productProperties": [
                        {"propertyName": "Kenan_BAN", "propertyValue": None},
                    ],
                }
            ],
            "relatedProducts": [],
        }
    ]
    client, _factory = patch_dependencies(
        [_response(json_data={"access_token": "token"}), _response(json_data=payload)]
    )

    result = await _invoke_tool(transaction_ids=["554298961"])

    assert result["success"] is True
    kenan_details = result["result"]["554298961"]["kenanBanDetails"]
    assert len(kenan_details) == 1
    assert kenan_details[0] == {"product_package_id": "PP-200", "kenan_ban": ""}


async def test_no_kenan_ban_property_produces_no_entry(patch_dependencies):
    payload = [
        {
            "productPackageId": "PP-300",
            "products": [
                {
                    "productInstanceId": "P-1",
                    "transactionId": "T-1",
                    "productPackageId": "PP-300",
                    "productName": "Internet",
                    "isParentProduct": True,
                    "productProperties": [
                        {"propertyName": "OtherProp", "propertyValue": "value"},
                    ],
                }
            ],
            "relatedProducts": [],
        }
    ]
    client, _factory = patch_dependencies(
        [_response(json_data={"access_token": "token"}), _response(json_data=payload)]
    )

    result = await _invoke_tool(transaction_ids=["554298961"])

    assert result["success"] is True
    kenan_details = result["result"]["554298961"]["kenanBanDetails"]
    assert len(kenan_details) == 0