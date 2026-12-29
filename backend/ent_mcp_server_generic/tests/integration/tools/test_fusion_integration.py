import pytest
import os
import sys
import time
from pathlib import Path

# Add ent_mcp_server_generic root to path for direct execution
project_root = Path(__file__).parent.parent
sys.path.insert(0, str(project_root))

# Import the FunctionTool wrapper and extract the callable function
from src.tools.fusion_get_csp_contact import tool as _fusion_tool_wrapped

def fusion_test_tool(*args, **kwargs):
    if hasattr(_fusion_tool_wrapped, 'fn') and callable(_fusion_tool_wrapped.fn):
        return _fusion_tool_wrapped.fn(*args, **kwargs)
    elif hasattr(_fusion_tool_wrapped, '_fn') and callable(_fusion_tool_wrapped._fn):
        return _fusion_tool_wrapped._fn(*args, **kwargs)
    elif hasattr(_fusion_tool_wrapped, 'func') and callable(_fusion_tool_wrapped.func):
        return _fusion_tool_wrapped.func(*args, **kwargs)
    elif callable(_fusion_tool_wrapped):
        return _fusion_tool_wrapped(*args, **kwargs)
    else:
        raise TypeError(
            f"Cannot call FunctionTool. Type: {type(_fusion_tool_wrapped).__name__}, "
            f"Available attributes: {[a for a in dir(_fusion_tool_wrapped) if not a.startswith('_')]}"
        )

# ... rest of your test code stays the same ...

# NOTE: This suite has no credential skip guard and asserts only that a
# response is returned. It makes live HTTP calls, so it is marked `integration`
# and is excluded from the default (`-m "not integration"`) CI lane.
pytestmark = [pytest.mark.integration, pytest.mark.http]

# ========================================================================
# EDGE CASES - Unusual inputs
# ========================================================================

class TestEdgeCases:
    def test_very_long_busorg(self):
        long_value = "A" * 1000
        result = fusion_test_tool(busorg=long_value)
        assert result is not None

    def test_special_characters_in_busorg(self):
        result = fusion_test_tool(busorg="FUSION-<>&\"'123")
        assert result is not None

    def test_unicode_characters(self):
        result = fusion_test_tool(busorg="FUSION-日本語-émojis-🔥-123")
        assert result is not None

    def test_sql_injection_attempt(self):
        result = fusion_test_tool(busorg="123'; DROP TABLE contacts; --")
        assert result is not None

    def test_xml_injection_attempt(self):
        result = fusion_test_tool(busorg="123</busorg><malicious>INJECTED</malicious><busorg>")
        assert result is not None

# ========================================================================
# BOUNDARY CASES - Testing limits
# ========================================================================

class TestBoundaryCases:
    def test_empty_busorg(self):
        result = fusion_test_tool(busorg="")
        assert result is not None

    def test_single_character_busorg(self):
        result = fusion_test_tool(busorg="A")
        assert result is not None

    def test_whitespace_only_busorg(self):
        result = fusion_test_tool(busorg="   ")
        assert result is not None

    def test_busorg_with_leading_trailing_spaces(self):
        result = fusion_test_tool(busorg="  123  ")
        assert result is not None

# ========================================================================
# FUNCTIONAL TEST CASES - Complete workflows
# ========================================================================

class TestFunctionalScenarios:
    def test_multiple_sequential_calls(self):
        busorgs = ["123", "456", "789"]
        results = []
        for b in busorgs:
            result = fusion_test_tool(busorg=b)
            results.append(result)
            time.sleep(0.5)
        assert len(results) == 3
        for result in results:
            assert result is not None

    def test_case_sensitivity(self):
        result1 = fusion_test_tool(busorg="abc")
        result2 = fusion_test_tool(busorg="ABC")
        assert result1 is not None
        assert result2 is not None

# ========================================================================
# PERFORMANCE TEST CASES
# ========================================================================

class TestPerformance:
    def test_response_time_under_30_seconds(self):
        start_time = time.time()
        result = fusion_test_tool(busorg="123")
        elapsed = time.time() - start_time
        assert result is not None
        print(f"Response time: {elapsed:.2f} seconds")
        assert elapsed < 30

    def test_rapid_successive_calls(self):
        results = []
        start_time = time.time()
        for i in range(5):
            result = fusion_test_tool(busorg=f"RAPID-{i}")
            results.append(result)
        elapsed = time.time() - start_time
        assert len(results) == 5
        print(f"5 calls completed in {elapsed:.2f} seconds")

# ========================================================================
# SECURITY TEST CASES
# ========================================================================

class TestSecurity:
    def test_credentials_in_environment(self):
        key = os.getenv("FUSION_KMDS_CONSUMER_KEY")
        secret = os.getenv("FUSION_KMDS_CONSUMER_SECRET")
        assert key is not None and len(key) > 0
        assert secret is not None and len(secret) > 0

    def test_ssl_connection(self):
        result = fusion_test_tool(busorg="123")
        assert result is not None
        if not result["success"]:
            error_msg = str(result["error"]).lower()
            assert "ssl" not in error_msg

# ========================================================================
# ERROR RECOVERY TEST CASES
# ========================================================================

class TestErrorRecovery:
    def test_error_response_structure(self):
        result = fusion_test_tool(busorg="")
        assert result is not None
        assert "success" in result
        assert "result" in result
        assert "error" in result
        if not result["success"]:
            assert result["error"] is not None

    def test_recovery_after_error(self):
        result1 = fusion_test_tool(busorg="INVALID")
        result2 = fusion_test_tool(busorg="123")
        assert result1 is not None
        assert result2 is not None

# ========================================================================
# DATA VALIDATION TEST CASES
# ========================================================================

class TestDataValidation:
    def test_busorg_case_sensitivity(self):
        result1 = fusion_test_tool(busorg="abc")
        result2 = fusion_test_tool(busorg="ABC")
        assert result1 is not None
        assert result2 is not None

# ========================================================================
# NEGATIVE TEST CASES - Expected failures
# ========================================================================

class TestNegativeCases:
    def test_invalid_credentials(self):
        orig_key = os.environ.get("FUSION_KMDS_CONSUMER_KEY")
        orig_secret = os.environ.get("FUSION_KMDS_CONSUMER_SECRET")
        os.environ["FUSION_KMDS_CONSUMER_KEY"] = ""
        os.environ["FUSION_KMDS_CONSUMER_SECRET"] = ""
        result = fusion_test_tool(busorg="123")
        assert result is not None
        assert result["success"] is False
        assert "error" in result
        # Restore
        if orig_key is not None:
            os.environ["FUSION_KMDS_CONSUMER_KEY"] = orig_key
        if orig_secret is not None:
            os.environ["FUSION_KMDS_CONSUMER_SECRET"] = orig_secret

    def test_timeout(self):
        result = fusion_test_tool(busorg="123", timeout=0)
        assert result is not None
        assert result["success"] is False

# ========================================================================
# POSITIVE TEST CASES - Valid scenarios
# ========================================================================
class TestPositiveCases:
    def test_valid_contact_found(self):
        result = fusion_test_tool(busorg="VALID_BUSORG_ID")  # Use real ID
        assert result is not None
        assert "success" in result
        assert "result" in result
        assert "error" in result
        if result["success"] and result["result"]["first_name"] is not None:
            assert isinstance(result["result"]["first_name"], str)

    

    def test_valid_no_contact_found(self):
        result = fusion_test_tool(busorg="999")
        assert result is not None
        assert "success" in result
        assert result["success"] is True
        assert result["result"]["first_name"] is None

    def test_with_custom_timeout(self):
        result = fusion_test_tool(busorg="123", timeout=60)
        assert result is not None
        assert "success" in result

    def test_partial_contact_data(self):
        result = fusion_test_tool(busorg="PARTIAL")
        assert result is not None
        assert "success" in result
        if result["success"]:
            assert "first_name" in result["result"]

# ========================================================================
# Add this at the end if you want to run with pytest directly
if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s", "--tb=short"])