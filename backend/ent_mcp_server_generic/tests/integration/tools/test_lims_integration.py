import os
import sys
import time
import concurrent.futures
from pathlib import Path
from dotenv import load_dotenv
import pytest

# Make ent_mcp_server_generic importable
repo_root = Path(__file__).resolve().parents[1]  # points to ent_mcp_server_generic/
sys.path.insert(0, str(repo_root))
load_dotenv()

# Env vars for skipping when not available
LIMS_USER = os.environ.get("LIMS_ORACLE_USER")
LIMS_PASSWORD = os.environ.get("LIMS_ORACLE_PASSWORD")

# Import the FunctionTool wrapper and extract the callable function
from src.tools.lims_get_service_status import tool as _lims_tool_wrapped

def lims_test_query_tool(*args, **kwargs):
    """Wrapper that calls the underlying function from the FunctionTool"""
    if hasattr(_lims_tool_wrapped, 'fn') and callable(_lims_tool_wrapped.fn):
        return _lims_tool_wrapped.fn(*args, **kwargs)
    elif hasattr(_lims_tool_wrapped, '_fn') and callable(_lims_tool_wrapped._fn):
        return _lims_tool_wrapped._fn(*args, **kwargs)
    elif hasattr(_lims_tool_wrapped, 'func') and callable(_lims_tool_wrapped.func):
        return _lims_tool_wrapped.func(*args, **kwargs)
    elif callable(_lims_tool_wrapped):
        return _lims_tool_wrapped(*args, **kwargs)
    else:
        raise TypeError(
            f"Cannot call FunctionTool. Type: {type(_lims_tool_wrapped).__name__}, "
            f"Available attributes: {[a for a in dir(_lims_tool_wrapped) if not a.startswith('_')]}"
        )

def print_result_details(result):
    """Helper function to print detailed result information"""
    print(f"  - Result type: {type(result).__name__}")
    if isinstance(result, dict):
        print(f"  - Keys: {list(result.keys())}")
    print(f"\n  ACTUAL DATA:")
    if isinstance(result, dict):
        for key, value in result.items():
            if value is None:
                display_value = "NULL"
            elif isinstance(value, str):
                display_value = f"'{value}'"
            elif isinstance(value, dict):
                display_value = f"{value}"
            else:
                display_value = str(value)
            print(f"    {key}: {display_value}")
    else:
        print(f"    {result}")

    if isinstance(result, dict) and result.get("success"):
        print(f"  - Status: SUCCESS")
    else:
        print(f"  - Status: FAILURE")

pytestmark = [
    pytest.mark.integration,
    pytest.mark.db,
    pytest.mark.skipif(
        not LIMS_USER or not LIMS_PASSWORD,
        reason="LIMS Oracle credentials not set in environment variables",
    ),
]

# ============================================================================
# POSITIVE TEST CASES - Valid scenarios
# ============================================================================
class TestPositiveCases:
    def test_valid_service_id_alphanumeric(self):
        service_id = "ABC123"
        result = lims_test_query_tool(service_id=service_id)
        print_result_details(result)

        assert isinstance(result, dict)
        assert set(result.keys()) == {"success", "result", "error"}
        if result["success"]:
            assert isinstance(result["result"], dict)
            assert "engineering_order_id" in result["result"]
            assert "service_status" in result["result"]
            assert result["error"] is None

    def test_valid_service_id_with_hyphen(self):
        service_id = "ABC-123"
        result = lims_test_query_tool(service_id=service_id)
        print_result_details(result)
        assert result["success"] is True

    def test_valid_trimmed_spaces(self):
        service_id = "  ABC123  "
        result = lims_test_query_tool(service_id=service_id)
        print_result_details(result)
        # Stripping should allow query to proceed
        assert "success" in result

# ============================================================================
# NEGATIVE TEST CASES - Expected failures and validation errors
# ============================================================================
class TestNegativeCases:
    def test_none_input(self):
        result = lims_test_query_tool(service_id=None)
        print_result_details(result)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_empty_string_input(self):
        result = lims_test_query_tool(service_id="")
        print_result_details(result)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_whitespace_only_input(self):
        result = lims_test_query_tool(service_id="   ")
        print_result_details(result)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_invalid_characters(self):
        for sid in ["ABC 123", "ABC$123", "测试123", "123--", "123 OR 1=1"]:
            result = lims_test_query_tool(service_id=sid)
            print_result_details(result)
            assert result["success"] is False
            assert result["error"]["type"] == "ValidationError"

    def test_invalid_credentials(self):
        service_id = "ABC123"
        valid_user = os.environ.get("LIMS_ORACLE_USER")
        valid_pass = os.environ.get("LIMS_ORACLE_PASSWORD")
        try:
            os.environ["LIMS_ORACLE_USER"] = "INVALID_USER"
            os.environ["LIMS_ORACLE_PASSWORD"] = "INVALID_PASS"
            result = lims_test_query_tool(service_id=service_id)
            print_result_details(result)
            assert result["success"] is False
            assert result["error"]["type"] == "ConnectionError"
        finally:
            if valid_user is not None:
                os.environ["LIMS_ORACLE_USER"] = valid_user
            else:
                os.environ.pop("LIMS_ORACLE_USER", None)
            if valid_pass is not None:
                os.environ["LIMS_ORACLE_PASSWORD"] = valid_pass
            else:
                os.environ.pop("LIMS_ORACLE_PASSWORD", None)

# ============================================================================
# EDGE CASE TEST CASES - Unusual inputs
# ============================================================================
class TestEdgeCases:
    def test_unicode_characters(self):
        result = lims_test_query_tool(service_id="测试123")
        print_result_details(result)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_hyphen_only_allowed_by_regex(self):
        result = lims_test_query_tool(service_id="----")
        print_result_details(result)
        # Should not be a validation error per regex; DB may return no rows
        if result["error"]:
            assert result["error"]["type"] != "ValidationError"

# ============================================================================
# BOUNDARY TEST CASES - Testing limits
# ============================================================================
class TestBoundaryCases:
    def test_single_char_service_id(self):
        result = lims_test_query_tool(service_id="A")
        print_result_details(result)
        assert "success" in result

    def test_max_length_service_id(self):
        service_id = "A" * 20
        result = lims_test_query_tool(service_id=service_id)
        print_result_details(result)
        assert "success" in result

    def test_exceeds_max_length_service_id(self):
        service_id = "A" * 21
        result = lims_test_query_tool(service_id=service_id)
        print_result_details(result)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert "20" in result["error"]["message"]

# ============================================================================
# SQL INJECTION PREVENTION TEST CASES
# ============================================================================
class TestSQLInjectionCases:
    def test_sql_comment_injection(self):
        result = lims_test_query_tool(service_id="123--")
        print_result_details(result)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_sql_or_injection(self):
        result = lims_test_query_tool(service_id="123 OR 1=1")
        print_result_details(result)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_sql_union_injection(self):
        result = lims_test_query_tool(service_id="123 UNION SELECT")
        print_result_details(result)
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

# ============================================================================
# FUNCTIONAL TEST CASES - Complete workflows
# ============================================================================
class TestFunctionalScenarios:
    def test_connection_cleanup(self):
        service_id = "ABC123"
        success_count = 0
        for _ in range(5):
            r = lims_test_query_tool(service_id=service_id)
            if r.get("success"):
                success_count += 1
        print(f"Successful executions: {success_count}/5")
        assert success_count == 5

    def test_concurrent_queries(self):
        service_id = "ABC123"
        def execute_query():
            return lims_test_query_tool(service_id=service_id)
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
            futures = [executor.submit(execute_query) for _ in range(3)]
            results = [f.result() for f in futures]
        successful_results = [r for r in results if r.get("success")]
        assert len(successful_results) == 3

    def test_different_service_ids(self):
        service_ids = ["ABC123", "XYZ789", "0001"]
        results = [lims_test_query_tool(service_id=sid) for sid in service_ids]
        for r in results:
            print_result_details(r)
        assert all("success" in r for r in results)

    def test_error_response_structure(self):
        result = lims_test_query_tool(service_id="%INVALID%")
        print_result_details(result)
        assert result["success"] is False
        assert result["result"] is None
        assert result["error"] is not None
        assert "type" in result["error"]
        assert "message" in result["error"]
        assert result["error"]["type"] == "ValidationError"

# ============================================================================
# PERFORMANCE TEST CASES
# ============================================================================
class TestPerformance:
    def test_query_execution_time(self):
        start = time.time()
        result = lims_test_query_tool(service_id="ABC123")
        elapsed = time.time() - start
        print(f"Execution time: {elapsed:.3f}s")
        print_result_details(result)
        assert elapsed < 10
        assert result["success"] is True

    def test_repeated_queries_performance(self):
        times = []
        for _ in range(5):
            start = time.time()
            r = lims_test_query_tool(service_id="ABC123")
            times.append(time.time() - start)
            assert r["success"] is True
        avg = sum(times) / len(times)
        print(f"Avg time: {avg:.3f}s")
        assert avg < 5

# ============================================================================
# DATA VALIDATION TEST CASES
# ============================================================================
class TestDataValidation:
    def test_engineering_order_id_field_type(self):
        r = lims_test_query_tool(service_id="ABC123")
        print_result_details(r)
        if r["success"] and r["result"] and r["result"].get("engineering_order_id") is not None:
            assert isinstance(r["result"]["engineering_order_id"], str)

    def test_service_status_field_type(self):
        r = lims_test_query_tool(service_id="ABC123")
        print_result_details(r)
        if r["success"] and r["result"] and r["result"].get("service_status") is not None:
            assert isinstance(r["result"]["service_status"], str)

if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])