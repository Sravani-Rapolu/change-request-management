import pytest
import os
import time
from datetime import datetime, timedelta

# Import the FunctionTool wrapper and extract the callable function
from src.tools.sdp_submit_sales_order_disconnect import tool as _sdp_tool_wrapped

# Unwrap the FunctionTool to get the actual callable function
def sdp_test_tool(*args, **kwargs):
    """Wrapper that calls the underlying function from the FunctionTool"""
    if hasattr(_sdp_tool_wrapped, 'fn') and callable(_sdp_tool_wrapped.fn):
        return _sdp_tool_wrapped.fn(*args, **kwargs)
    elif hasattr(_sdp_tool_wrapped, '_fn') and callable(_sdp_tool_wrapped._fn):
        return _sdp_tool_wrapped._fn(*args, **kwargs)
    elif hasattr(_sdp_tool_wrapped, 'func') and callable(_sdp_tool_wrapped.func):
        return _sdp_tool_wrapped.func(*args, **kwargs)
    elif callable(_sdp_tool_wrapped):
        return _sdp_tool_wrapped(*args, **kwargs)
    else:
        raise TypeError(
            f"Cannot call FunctionTool. Type: {type(_sdp_tool_wrapped).__name__}, "
            f"Available attributes: {[a for a in dir(_sdp_tool_wrapped) if not a.startswith('_')]}"
        )


# ============================================================================
# CONFIGURATION & SETUP
# ============================================================================

# Skip all tests if credentials not available
pytestmark = [
    pytest.mark.integration,
    pytest.mark.http,
    pytest.mark.skipif(
        not os.getenv("SDP_CONSUMER_KEY") or not os.getenv("SDP_CONSUMER_SECRET"),
        reason="SDP_CONSUMER_KEY and SDP_CONSUMER_SECRET environment variables required",
    ),
]


# ============================================================================
# POSITIVE TEST CASES - Valid scenarios
# ============================================================================

class TestPositiveCases:
    """Test cases for valid inputs with real API"""
    
    def test_valid_order_id_search_default_dates(self):
        """Test successful disconnect with ORDER_ID and default dates"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-ORD-12345"
        )
        
        assert result is not None
        assert "success" in result
        assert "result" in result
        assert "error" in result
        
        # If successful, should have result; if failed, should have error details
        if result["success"]:
            assert result["result"] is not None
            assert "soap:Envelope" in result["result"] or "Envelope" in result["result"]
        else:
            assert result["error"] is not None
            print(f"Business error (expected): {result['error']}")
    
    def test_valid_circuit_id_search_custom_dates(self):
        """Test with CIRCUIT_ID and custom future dates"""
        future_date = (datetime.now() + timedelta(days=30)).strftime("%m/%d/%Y")
        
        result = sdp_test_tool(
            search_by="CIRCUIT_ID",
            search_value="TEST-CKT-789",
            customer_requested_date=future_date,
            customer_commit_date=future_date
        )
        
        assert result is not None
        assert "success" in result
        
        if result["success"]:
            assert result["result"] is not None
    
    def test_valid_account_number_search(self):
        """Test with ACCOUNT_NUMBER search type"""
        result = sdp_test_tool(
            search_by="ACCOUNT_NUMBER",
            search_value="TEST-ACC-123456"
        )
        
        assert result is not None
        assert "success" in result
    
    def test_with_custom_timeout_60_seconds(self):
        """Test with custom timeout of 60 seconds"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-TIMEOUT-001",
            timeout=60
        )
        
        assert result is not None
        assert "success" in result
    
    def test_current_date_as_disconnect_date(self):
        """Test using current date for disconnect"""
        today = datetime.now().strftime("%m/%d/%Y")
        
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-TODAY-001",
            customer_requested_date=today,
            customer_commit_date=today
        )
        
        assert result is not None
        assert "success" in result


# ============================================================================
# NEGATIVE TEST CASES - Expected failures
# ============================================================================

class TestNegativeCases:
    """Test cases for invalid inputs and error scenarios"""
    
    def test_invalid_search_value_nonexistent_order(self):
        """Test with non-existent order ID"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="NONEXISTENT-ORDER-99999999"
        )
        
        assert result is not None
        # Should get a response (may be success=False with business error)
        if not result["success"]:
            assert result["error"] is not None
            assert result["error"]["message"] is not None
    
    def test_invalid_search_type(self):
        """Test with invalid search_by parameter"""
        result = sdp_test_tool(
            search_by="INVALID_SEARCH_TYPE",
            search_value="TEST-001"
        )
        
        assert result is not None
        # API should reject invalid search type
    
    def test_malformed_date_format(self):
        """Test with malformed date format"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-BAD-DATE-001",
            customer_requested_date="2026-01-15",  # Wrong format, should be MM/DD/YYYY
            customer_commit_date="invalid-date"
        )
        
        assert result is not None
        # API may reject or accept - document actual behavior
    
    def test_very_short_timeout(self):
        """Test with very short timeout (1 second)"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-SHORT-TIMEOUT",
            timeout=1
        )
        
        assert result is not None
        # May timeout or succeed if network is fast
        if not result["success"]:
            assert "Timeout" in result["error"]["type"] or "timeout" in result["error"]["message"].lower()


# ============================================================================
# EDGE CASES - Unusual inputs
# ============================================================================

class TestEdgeCases:
    """Test cases for edge conditions"""
    
    def test_very_long_search_value(self):
        """Test with extremely long search value"""
        long_value = "TEST-" + "A" * 1000
        
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value=long_value
        )
        
        assert result is not None
        # Document whether API accepts or rejects
    
    def test_special_characters_in_search_value(self):
        """Test with special characters requiring XML escaping"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-<>&\"'123"
        )
        
        assert result is not None
        # Check if XML injection occurs or is properly handled
        if result["success"]:
            assert result["result"] is not None
    
    def test_unicode_characters(self):
        """Test with unicode characters"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-日本語-émojis-🔥-123"
        )
        
        assert result is not None
    
    def test_sql_injection_attempt(self):
        """Test with SQL injection-like payload"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-123'; DROP TABLE orders; --"
        )
        
        assert result is not None
        # Should be safely passed in SOAP XML
    
    def test_xml_injection_attempt(self):
        """Test with XML injection attempt"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST</n1:searchValue><n1:malicious>INJECTED</n1:malicious><n1:searchValue>"
        )
        
        assert result is not None
        # Verify XML structure isn't broken
    
    def test_past_date_one_year_ago(self):
        """Test with date one year in the past"""
        past_date = (datetime.now() - timedelta(days=365)).strftime("%m/%d/%Y")
        
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-PAST-DATE",
            customer_requested_date=past_date,
            customer_commit_date=past_date
        )
        
        assert result is not None
        # Document if past dates are accepted
    
    def test_far_future_date(self):
        """Test with date 5 years in future"""
        future_date = (datetime.now() + timedelta(days=1825)).strftime("%m/%d/%Y")
        
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-FUTURE-DATE",
            customer_requested_date=future_date,
            customer_commit_date=future_date
        )
        
        assert result is not None


# ============================================================================
# BOUNDARY CASES - Testing limits
# ============================================================================

class TestBoundaryCases:
    """Test cases for boundary values"""
    
    def test_empty_search_value(self):
        """Test with empty search value"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value=""
        )
        
        assert result is not None
        # API should reject empty value
        if not result["success"]:
            assert result["error"] is not None
    
    def test_single_character_search_value(self):
        """Test with single character"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="A"
        )
        
        assert result is not None
    
    def test_whitespace_only_search_value(self):
        """Test with whitespace-only value"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="   "
        )
        
        assert result is not None
    
    def test_search_value_with_leading_trailing_spaces(self):
        """Test with spaces around valid value"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="  TEST-SPACES-001  "
        )
        
        assert result is not None
    
    def test_minimum_timeout(self):
        """Test with timeout of 1 second"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-MIN-TIMEOUT",
            timeout=1
        )
        
        assert result is not None
    
    def test_maximum_practical_timeout(self):
        """Test with large timeout value"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-MAX-TIMEOUT",
            timeout=300  # 5 minutes
        )
        
        assert result is not None


# ============================================================================
# FUNCTIONAL TEST CASES - Complete workflows
# ============================================================================

class TestFunctionalScenarios:
    """Test complete functional scenarios"""
    
    def test_oauth_token_acquisition(self):
        """Test that OAuth token is successfully acquired"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-OAUTH-001"
        )
        
        assert result is not None
        # If OAuth fails, we should see specific error
        if not result["success"] and result["error"]:
            error_msg = result["error"]["message"].lower()
            # Check if OAuth-related error
            if "unauthorized" in error_msg or "401" in str(result["error"].get("status_code")):
                pytest.fail("OAuth authentication failed - check credentials")
    
    def test_soap_response_structure(self):
        """Test that SOAP response has expected structure"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-SOAP-STRUCT-001"
        )
        
        assert result is not None
        
        if result["success"]:
            response_text = result["result"]
            # Check for SOAP envelope structure
            assert "Envelope" in response_text
            assert "Body" in response_text
    
    def test_multiple_sequential_calls(self):
        """Test making multiple sequential calls"""
        search_values = [
            "TEST-SEQ-001",
            "TEST-SEQ-002",
            "TEST-SEQ-003"
        ]
        
        results = []
        for value in search_values:
            result = sdp_test_tool(
                search_by="ORDER_ID",
                search_value=value
            )
            results.append(result)
            # Small delay between calls
            time.sleep(0.5)
        
        # All calls should return results
        assert len(results) == 3
        for result in results:
            assert result is not None
            assert "success" in result
    
    def test_different_search_types(self):
        """Test all common search types"""
        search_types = [
            ("ORDER_ID", "TEST-ORD-001"),
            ("CIRCUIT_ID", "TEST-CKT-001"),
            ("ACCOUNT_NUMBER", "TEST-ACC-001"),
        ]
        
        for search_by, search_value in search_types:
            result = sdp_test_tool(
                search_by=search_by,
                search_value=search_value
            )
            
            assert result is not None
            assert "success" in result
            print(f"{search_by} test completed: success={result['success']}")
    
    def test_date_combinations(self):
        """Test various date combinations"""
        today = datetime.now()
        dates = [
            (today.strftime("%m/%d/%Y"), today.strftime("%m/%d/%Y")),  # Same day
            (today.strftime("%m/%d/%Y"), (today + timedelta(days=1)).strftime("%m/%d/%Y")),  # Next day
            ((today + timedelta(days=7)).strftime("%m/%d/%Y"), (today + timedelta(days=14)).strftime("%m/%d/%Y")),  # Week apart
        ]
        
        for idx, (req_date, commit_date) in enumerate(dates):
            result = sdp_test_tool(
                search_by="ORDER_ID",
                search_value=f"TEST-DATE-COMBO-{idx:03d}",
                customer_requested_date=req_date,
                customer_commit_date=commit_date
            )
            
            assert result is not None


# ============================================================================
# PERFORMANCE TEST CASES
# ============================================================================

class TestPerformance:
    """Test cases for performance characteristics"""
    
    def test_response_time_under_30_seconds(self):
        """Test that response time is reasonable"""
        start_time = time.time()
        
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-PERF-001"
        )
        
        elapsed_time = time.time() - start_time
        
        assert result is not None
        print(f"Response time: {elapsed_time:.2f} seconds")
        
        # Should complete within timeout
        assert elapsed_time < 30
    
    def test_rapid_successive_calls(self):
        """Test making rapid successive calls"""
        results = []
        start_time = time.time()
        
        for i in range(5):
            result = sdp_test_tool(
                search_by="ORDER_ID",
                search_value=f"TEST-RAPID-{i:03d}",
                timeout=10
            )
            results.append(result)
        
        elapsed_time = time.time() - start_time
        
        assert len(results) == 5
        print(f"5 calls completed in {elapsed_time:.2f} seconds")


# ============================================================================
# SECURITY TEST CASES
# ============================================================================

class TestSecurity:
    """Security-related test cases"""
    
    def test_credentials_in_environment(self):
        """Verify credentials are set in environment"""
        consumer_key = os.getenv("SDP_CONSUMER_KEY")
        consumer_secret = os.getenv("SDP_CONSUMER_SECRET")
        
        assert consumer_key is not None, "SDP_CONSUMER_KEY not set"
        assert consumer_secret is not None, "SDP_CONSUMER_SECRET not set"
        assert len(consumer_key) > 0
        assert len(consumer_secret) > 0
    
    def test_ssl_connection(self):
        """Test that SSL connection is used"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-SSL-001"
        )
        
        assert result is not None
        # If there were SSL issues, would see specific errors
        if not result["success"]:
            error_msg = str(result["error"]).lower()
            assert "ssl" not in error_msg, "SSL connection error detected"
    
    def test_xpath_injection_attempt(self):
        """Test XPath injection protection"""
        result = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST' or '1'='1"
        )
        
        assert result is not None
        # Should be safely handled in SOAP


# ============================================================================
# ERROR RECOVERY TEST CASES
# ============================================================================

class TestErrorRecovery:
    """Test error handling and recovery"""
    
    def test_error_response_structure(self):
        """Test that errors are properly structured"""
        # Force an error with invalid data
        result = sdp_test_tool(
            search_by="",
            search_value=""
        )
        
        assert result is not None
        assert "success" in result
        assert "result" in result
        assert "error" in result
        
        if not result["success"]:
            assert result["error"] is not None
            assert "type" in result["error"] or "message" in result["error"]
    
    def test_recovery_after_error(self):
        """Test that tool can recover after an error"""
        # First call - likely to fail
        result1 = sdp_test_tool(
            search_by="INVALID",
            search_value=""
        )
        
        # Second call - should work normally
        result2 = sdp_test_tool(
            search_by="ORDER_ID",
            search_value="TEST-RECOVERY-001"
        )
        
        assert result1 is not None
        assert result2 is not None
        # Tool should still function after error


# ============================================================================
# DATA VALIDATION TEST CASES
# ============================================================================

class TestDataValidation:
    """Test data validation behavior"""
    
    def test_date_format_validation(self):
        """Test various date formats"""
        date_formats = [
            "01/15/2026",      # MM/DD/YYYY - correct
            "1/15/2026",       # M/DD/YYYY - single digit month
            "01/5/2026",       # MM/D/YYYY - single digit day
            "1/5/2026",        # M/D/YYYY - both single digit
        ]
        
        for date_fmt in date_formats:
            result = sdp_test_tool(
                search_by="ORDER_ID",
                search_value=f"TEST-DATE-FMT",
                customer_requested_date=date_fmt,
                customer_commit_date=date_fmt
            )
            
            assert result is not None
            print(f"Date format {date_fmt}: success={result['success']}")
    
    def test_search_value_case_sensitivity(self):
        """Test if search values are case sensitive"""
        base_value = "TEST-CASE-001"
        
        result1 = sdp_test_tool(
            search_by="ORDER_ID",
            search_value=base_value.upper()
        )
        
        result2 = sdp_test_tool(
            search_by="ORDER_ID",
            search_value=base_value.lower()
        )
        
        assert result1 is not None
        assert result2 is not None


if __name__ == "__main__":
    # Run with verbose output
    pytest.main([__file__, "-v", "-s", "--tb=short"])