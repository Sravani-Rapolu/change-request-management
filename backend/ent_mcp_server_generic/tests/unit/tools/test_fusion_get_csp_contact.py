"""Unit tests for src/tools/fusion_get_csp_contact.py.

The CDW01P contact lookup is mocked by patching ``oracledb`` and
``connect_oracle`` with a fake async driver, and the retained customer-account HTTP call is mocked by patching
``get_async_http_client``. ``get_credential`` is stubbed throughout.
"""
from unittest.mock import MagicMock

import httpx
import pytest

import src.tools.fusion_get_csp_contact as fusion_module
from src.tools.fusion_get_csp_contact import tool as fusion_tool

pytestmark = [pytest.mark.unit]

MODULE_PATH = "src.tools.fusion_get_csp_contact"

# Column order returned by the CDW01P query.
COLS = [
    "CUSTOMERNAME",
    "CUSTOMERNUMBER",
    "EMP_FIRST_NAME",
    "EMP_LAST_NAME",
    "ROLE_NAME",
    "EMP_JOB_TITLE_NAME",
    "EMP_EMAIL_ADDR",
    "EMP_PHONE_NBR",
    "ID",
]

CSP_ROW = ("Acme Corp", "CUST1", "Jane", "Doe", "Customer Success Professional", "CSP Title", "jane@example.com", "111", "id-1")
AM_ROW = ("Acme Corp", "CUST1", "John", "Smith", "Account Manager", "AM Title", "john@example.com", "222", "id-2")

TOKEN_OK = {"access_token": "tok"}
ACCOUNT_OK = [{"industryVerticalType": "Tech", "industrySubVerticalType": "Software", "level3TargetTierName": "Enterprise"}]


def _resp(status_code=200, json_data=None, raise_status=False):
    resp = MagicMock(name="response")
    resp.status_code = status_code
    resp.json = MagicMock(return_value=json_data)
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


class FakeCursor:
    def __init__(self, rows, cols, raise_on_execute=False):
        self._rows = rows
        self.description = [(c,) for c in cols] if cols else None
        self._raise = raise_on_execute
        self.closed = False
        self.executed = []

    async def execute(self, query, params):
        self.executed.append((query, params))
        if self._raise:
            raise Exception("query boom")

    async def fetchall(self):
        return self._rows

    def close(self):
        self.closed = True


class FakeConn:
    def __init__(self, cursor):
        self._cursor = cursor
        self.closed = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        await self.close()

    def cursor(self):
        return self._cursor

    async def close(self):
        self.closed = True


class FakeOracle:
    def __init__(self, conn=None, connect_error=None):
        self._conn = conn
        self._connect_error = connect_error
        self.connect_called = False

    def makedsn(self, host, port, service_name=None):
        return f"{host}:{port}/{service_name}"

    async def connect(self, **kwargs):
        self.connect_called = True
        if self._connect_error:
            raise self._connect_error
        return self._conn


@pytest.fixture
def patch_env(monkeypatch):
    def _apply(rows=None, cols=None, connect_error=None, execute_error=False, http_queue=None):
        cursor = FakeCursor(rows if rows is not None else [], cols or COLS, raise_on_execute=execute_error)
        conn = FakeConn(cursor)
        oracle = FakeOracle(conn=conn, connect_error=connect_error)
        monkeypatch.setattr(fusion_module, "oracledb", oracle)
        monkeypatch.setattr(fusion_module, "connect_oracle", oracle.connect)
        client = FakeClient(http_queue or [])
        factory = MagicMock(return_value=client)
        monkeypatch.setattr(fusion_module, "get_async_http_client", factory)
        monkeypatch.setattr(fusion_module, "get_credential", lambda *_a, **_k: "cred")
        return {"cursor": cursor, "conn": conn, "oracle": oracle, "client": client, "factory": factory}

    return _apply


async def call(**kwargs):
    # FunctionTool (newer fastmcp) wraps the coroutine under .fn; plain functions are called directly.
    fn = getattr(fusion_tool, "fn", fusion_tool)
    return await fn(**kwargs)


class TestFusionValidation:
    @pytest.mark.parametrize(
        "busorg",
        [
            "",              # empty
            "bad org!",      # space + invalid char
            "org@1",         # invalid special character
            "A" * 51,        # exceeds MAX_BUSORG_LEN (50)
        ],
    )
    async def test_invalid_input_returns_validation_error_without_db(self, patch_env, busorg):
        env = patch_env()

        result = await call(busorg=busorg)

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ValidationError"
        assert env["oracle"].connect_called is False
        env["factory"].assert_not_called()


class TestFusionHappyPath:
    async def test_contact_found_maps_fields_and_binds_busorg(self, patch_env):
        env = patch_env(rows=[CSP_ROW], http_queue=[_resp(json_data=TOKEN_OK), _resp(json_data=ACCOUNT_OK)])

        result = await call(busorg="CUST1")

        assert result["success"] is True
        assert result["error"] is None
        res = result["result"]
        assert res["customer_number"] == "CUST1"
        assert res["customer_name"] == "Acme Corp"
        assert res["first_name"] == "Jane"
        assert res["last_name"] == "Doe"
        assert res["email_address"] == "jane@example.com"
        assert res["phone_number"] == "111"
        assert res["role_name"] == "Customer Success Professional"
        assert res["job_title"] == "CSP Title"
        # Dropped fields must not be present.
        assert "secondary_phone_number" not in res
        # Industry fields enriched via the retained customer-account call.
        assert res["industry_vertical_type"] == "Tech"
        assert res["industry_sub_vertical_type"] == "Software"
        assert res["level3_target_tier_name"] == "Enterprise"
        # busorg is passed as a bind variable (guards injection).
        assert env["cursor"].executed[0][1] == {"CUST_NBR": "CUST1"}
        assert env["conn"].closed is True
        assert env["client"].closed is True

    async def test_no_rows_returns_message_with_api_fields(self, patch_env):
        patch_env(rows=[], http_queue=[_resp(json_data=TOKEN_OK), _resp(json_data=ACCOUNT_OK)])

        result = await call(busorg="CUST1")

        assert result["success"] is True
        assert result["error"] is None
        assert result["result"]["message"] == "no contact details found"
        assert result["result"]["industry_vertical_type"] == "Tech"
        assert result["result"]["industry_sub_vertical_type"] == "Software"
        assert result["result"]["level3_target_tier_name"] == "Enterprise"

    async def test_no_rows_with_api_failure_returns_message_and_error(self, patch_env):
        patch_env(rows=[], http_queue=[httpx.ConnectError("boom")])

        result = await call(busorg="CUST1")

        assert result["success"] is False
        assert result["result"]["message"] == "no contact details found"
        assert result["result"]["industry_vertical_type"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_null_mandatory_fields_return_none_text(self, patch_env):
        row = ("Acme Corp", "CUST1", None, "  ", "Customer Success Professional", None, None, None, "id-1")
        patch_env(rows=[row], http_queue=[_resp(json_data=TOKEN_OK), _resp(json_data=ACCOUNT_OK)])

        result = await call(busorg="CUST1")

        assert result["success"] is True
        res = result["result"]
        assert res["first_name"] == "None"
        assert res["last_name"] == "None"
        assert res["email_address"] == "None"
        assert res["phone_number"] == "None"
        # Optional fields are left untouched.
        assert res["job_title"] is None

    async def test_role_priority_prefers_csp_over_account_manager(self, patch_env):
        patch_env(rows=[AM_ROW, CSP_ROW], http_queue=[_resp(json_data=TOKEN_OK), _resp(json_data=ACCOUNT_OK)])

        result = await call(busorg="CUST1")

        assert result["success"] is True
        assert result["result"]["role_name"] == "Customer Success Professional"

    async def test_account_manager_returned_when_no_csp(self, patch_env):
        patch_env(rows=[AM_ROW], http_queue=[_resp(json_data=TOKEN_OK), _resp(json_data=ACCOUNT_OK)])

        result = await call(busorg="CUST1")

        assert result["success"] is True
        assert result["result"]["role_name"] == "Account Manager"

    async def test_unpreferred_role_returns_no_contact(self, patch_env, monkeypatch):
        other_row = ("Acme Corp", "CUST1", "Ann", "Lee", "OtherRole", "Title", "ann@example.com", "333", "id-3")
        monkeypatch.setitem(fusion_module._CFG, "role_priority", ["Customer Success Professional", "Account Manager"])
        patch_env(rows=[other_row], http_queue=[_resp(json_data=TOKEN_OK), _resp(json_data=ACCOUNT_OK)])

        result = await call(busorg="CUST1")

        assert result["success"] is True
        assert result["result"]["message"] == "no contact details found"
        assert result["result"]["industry_vertical_type"] == "Tech"

    async def test_industry_fetch_failure_returns_partial_data_with_error(self, patch_env):
        env = patch_env(rows=[CSP_ROW], http_queue=[httpx.ConnectError("boom")])

        result = await call(busorg="CUST1")

        # Contact was found but enrichment failed: partial success with error details.
        assert result["success"] is False
        assert result["result"]["role_name"] == "Customer Success Professional"
        assert result["result"]["industry_vertical_type"] is None
        assert result["error"]["type"] == "ConnectionError"
        assert env["client"].closed is True

    async def test_industry_token_auth_failure_returns_authentication_error(self, patch_env):
        env = patch_env(rows=[CSP_ROW], http_queue=[_resp(status_code=401, raise_status=True)])

        result = await call(busorg="CUST1")

        assert result["success"] is False
        assert result["result"]["role_name"] == "Customer Success Professional"
        assert result["error"]["type"] == "AuthenticationError"
        assert env["client"].closed is True

    async def test_industry_account_http_error_returns_query_error(self, patch_env):
        env = patch_env(
            rows=[CSP_ROW],
            http_queue=[_resp(json_data=TOKEN_OK), _resp(status_code=500, raise_status=True)],
        )

        result = await call(busorg="CUST1")

        assert result["success"] is False
        assert result["result"]["role_name"] == "Customer Success Professional"
        assert result["error"]["type"] == "QueryError"
        assert env["client"].closed is True


class TestFusionFailures:
    async def test_db_connect_error_returns_connection_error(self, patch_env):
        patch_env(connect_error=Exception("no db"))

        result = await call(busorg="CUST1")

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "ConnectionError"

    async def test_query_execution_error_returns_query_error(self, patch_env):
        patch_env(execute_error=True)

        result = await call(busorg="CUST1")

        assert result["success"] is False
        assert result["result"] is None
        assert result["error"]["type"] == "QueryError"
