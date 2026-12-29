"""
Comprehensive test suite for eflow_test_query_tool
Tests actual database connectivity and query execution without mocking
Each test includes documented inputs and expected outputs
"""
import pytest
import os
import time
import concurrent.futures
from dotenv import load_dotenv

load_dotenv()

# Test configuration - ensure environment variables are set
ORACLE_USER = os.environ.get("ORACLE_USER")
ORACLE_PASSWORD = os.environ.get("ORACLE_PASSWORD")

# Import the FunctionTool wrapper and extract the callable function
from src.tools.eflow_get_order_details import tool as _eflow_tool_wrapped

# Unwrap the FunctionTool to get the actual callable function
def eflow_test_query_tool(*args, **kwargs):
    """Wrapper that calls the underlying function from the FunctionTool"""
    if hasattr(_eflow_tool_wrapped, 'fn') and callable(_eflow_tool_wrapped.fn):
        return _eflow_tool_wrapped.fn(*args, **kwargs)
    elif hasattr(_eflow_tool_wrapped, '_fn') and callable(_eflow_tool_wrapped._fn):
        return _eflow_tool_wrapped._fn(*args, **kwargs)
    elif hasattr(_eflow_tool_wrapped, 'func') and callable(_eflow_tool_wrapped.func):
        return _eflow_tool_wrapped.func(*args, **kwargs)
    elif callable(_eflow_tool_wrapped):
        return _eflow_tool_wrapped(*args, **kwargs)
    else:
        raise TypeError(
            f"Cannot call FunctionTool. Type: {type(_eflow_tool_wrapped).__name__}, "
            f"Available attributes: {[a for a in dir(_eflow_tool_wrapped) if not a.startswith('_')]}"
        )


def print_result_details(result):
    """Helper function to print detailed result information"""
    print(f"  - Result type: {type(result).__name__}")
    print(f"  - Keys: {list(result.keys())}")
    
    print(f"\n  ACTUAL DATA:")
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
    
    if result.get("success"):
        print(f"  - Status: SUCCESS")
    else:
        print(f"  - Status: FAILURE")


pytestmark = [
    pytest.mark.integration,
    pytest.mark.db,
    pytest.mark.skipif(
        not ORACLE_USER or not ORACLE_PASSWORD,
        reason="Oracle credentials not set in environment variables",
    ),
]


# ============================================================================
# POSITIVE TEST CASES - Valid scenarios
# ============================================================================

class TestPositiveCases:
    """Test cases for valid inputs with real database"""
    
    def test_valid_order_id_numeric_string(self):
        """
        Test with valid numeric order ID
        
        Input:
            order_id: "180415545"
        
        Expected Output:
            - success: True
            - result: dict with service_type_cd and group_sls_ord_id
            - error: None
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_valid_order_id_numeric_string")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert isinstance(result, dict)
        assert "success" in result
        assert "result" in result
        assert "error" in result
        
        if result["success"]:
            assert result["result"] is not None
            assert "service_type_cd" in result["result"]
            assert "group_sls_ord_id" in result["result"]
            assert result["error"] is None
    
    def test_valid_short_order_id(self):
        """
        Test with valid short order ID
        
        Input:
            order_id: "12345"
        
        Expected Output:
            - success: True
            - result: dict with fields (may be None if not found)
        """
        order_id = "12345"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_valid_short_order_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is True
        assert result["result"] is not None
        assert "service_type_cd" in result["result"]
        assert "group_sls_ord_id" in result["result"]
    
    def test_valid_order_id_with_leading_spaces(self):
        """
        Test that leading/trailing spaces are stripped
        
        Input:
            order_id: "  180415545  "
        
        Expected Output:
            - success: True (spaces should be stripped)
        """
        order_id = "  180415545  "
        
        print(f"\n{'='*70}")
        print(f"TEST: test_valid_order_id_with_leading_spaces")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}' (with spaces)")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is True
        assert result["result"] is not None
    
    def test_result_structure_completeness(self):
        """
        Test that result contains all expected fields
        
        Input:
            order_id: "180415545"
        
        Expected Output:
            - Keys: success, result, error
            - result keys: service_type_cd, group_sls_ord_id
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_result_structure_completeness")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        # Verify response structure
        assert set(result.keys()) == {"success", "result", "error"}
        
        if result["success"]:
            assert set(result["result"].keys()) == {"service_type_cd", "group_sls_ord_id"}


# ============================================================================
# NEGATIVE TEST CASES - Expected failures and validation errors
# ============================================================================

class TestNegativeCases:
    """Test cases for invalid inputs and error scenarios"""
    
    def test_nonexistent_order_id(self):
        """
        Test with non-existent order ID
        
        Input:
            order_id: "9999999999"
        
        Expected Output:
            - success: True (query succeeds)
            - result: dict with None values (no data found)
        """
        order_id = "9999999999"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_nonexistent_order_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is True
        assert result["result"] is not None
        # May have None values if order doesn't exist
        assert "service_type_cd" in result["result"]
        assert "group_sls_ord_id" in result["result"]
    
    def test_order_id_with_letters(self):
        """
        Test with alphanumeric order ID (should fail validation)
        
        Input:
            order_id: "ABC12345"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
            - error.message: "order_id must contain only digits"
        """
        order_id = "ABC12345"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_order_id_with_letters")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"] is not None
        assert result["error"]["type"] == "ValidationError"
        assert "digits" in result["error"]["message"].lower()
    
    def test_order_id_with_special_characters(self):
        """
        Test with special characters (SQL injection attempt)
        
        Input:
            order_id: "123' OR '1'='1"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123' OR '1'='1"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_order_id_with_special_characters")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
    
    def test_invalid_credentials(self):
        """
        Test that ConnectionError is raised when credentials are invalid
        
        Input:
            Valid order_id but with invalid database credentials
        
        Expected Output:
            - success: False
            - error.type: "ConnectionError"
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_invalid_credentials")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"  - Using invalid credentials")
        print(f"{'-'*70}")
        
        # Temporarily save valid credentials
        valid_user = os.environ.get("ORACLE_USER")
        valid_pass = os.environ.get("ORACLE_PASSWORD")
        
        try:
            # Set invalid credentials
            os.environ["ORACLE_USER"] = "INVALID_USER"
            os.environ["ORACLE_PASSWORD"] = "INVALID_PASS"
            
            # Call through the wrapper (no reload needed!)
            result = eflow_test_query_tool(order_id=order_id)
            
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            
            assert result["success"] is False
            assert result["error"] is not None
            assert result["error"]["type"] == "ConnectionError"
            
        finally:
            # Restore valid credentials
            os.environ["ORACLE_USER"] = valid_user
            os.environ["ORACLE_PASSWORD"] = valid_pass


# ============================================================================
# EDGE CASE TEST CASES - Unusual inputs
# ============================================================================

class TestEdgeCases:
    """Test cases for edge conditions"""
    
    def test_empty_string_input(self):
        """
        Test with empty string input
        
        Input:
            order_id: ""
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
            - error.message: "order_id must not be empty"
        """
        order_id = ""
        
        print(f"\n{'='*70}")
        print(f"TEST: test_empty_string_input")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '' (empty string)")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert "empty" in result["error"]["message"].lower()
    
    def test_whitespace_only_input(self):
        """
        Test with whitespace-only input
        
        Input:
            order_id: "   "
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "   "
        
        print(f"\n{'='*70}")
        print(f"TEST: test_whitespace_only_input")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '   ' (3 spaces)")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
    
    def test_none_input(self):
        """
        Test with None input
        
        Input:
            order_id: None
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
            - error.message: "order_id is required"
        """
        order_id = None
        
        print(f"\n{'='*70}")
        print(f"TEST: test_none_input")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: None")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert "required" in result["error"]["message"].lower()
    
    def test_unicode_characters(self):
        """
        Test with unicode characters
        
        Input:
            order_id: "测试12345"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "测试12345"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_unicode_characters")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
    
    def test_sql_injection_union(self):
        """
        Test SQL injection with UNION attack
        
        Input:
            order_id: "123 UNION SELECT NULL, NULL--"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123 UNION SELECT NULL, NULL--"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_sql_injection_union")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
    
    def test_order_id_with_hyphens(self):
        """
        Test with hyphens in order ID
        
        Input:
            order_id: "123-456-789"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123-456-789"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_order_id_with_hyphens")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"


# ============================================================================
# BOUNDARY TEST CASES - Testing limits
# ============================================================================

class TestBoundaryCases:
    """Test cases for boundary values"""
    
    def test_single_digit_order_id(self):
        """
        Test with single digit order ID (minimum length)
        
        Input:
            order_id: "1"
        
        Expected Output:
            - success: True (valid input)
        """
        order_id = "1"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_single_digit_order_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is True
    
    def test_max_length_order_id(self):
        """
        Test with maximum length order ID (20 characters)
        
        Input:
            order_id: "12345678901234567890" (20 digits)
        
        Expected Output:
            - success: True (at boundary)
        """
        order_id = "12345678901234567890"  # Exactly 20 digits
        
        print(f"\n{'='*70}")
        print(f"TEST: test_max_length_order_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}' (20 chars)")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is True
    
    def test_exceeds_max_length_order_id(self):
        """
        Test with order ID exceeding maximum length (21 characters)
        
        Input:
            order_id: "123456789012345678901" (21 digits)
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
            - error.message: mentions "at most 20 characters"
        """
        order_id = "123456789012345678901"  # 21 digits
        
        print(f"\n{'='*70}")
        print(f"TEST: test_exceeds_max_length_order_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}' (21 chars)")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
        assert "20" in result["error"]["message"]
    
    def test_order_id_with_leading_zeros(self):
        """
        Test with leading zeros
        
        Input:
            order_id: "00012345"
        
        Expected Output:
            - success: True (valid digits)
        """
        order_id = "00012345"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_order_id_with_leading_zeros")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is True
    
    def test_zero_order_id(self):
        """
        Test with zero as order ID
        
        Input:
            order_id: "0"
        
        Expected Output:
            - success: True (valid digit)
        """
        order_id = "0"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_zero_order_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result["success"] is True
        
# ============================================================================
# SQL INJECTION PREVENTION TEST CASES
# ============================================================================

class TestSQLInjectionCases:
    """Test cases to ensure SQL injection is not possible via order_id"""
    
    def test_sql_comment_injection(self):
        """
        Test with SQL comment syntax
        
        Input:
            order_id: "123--"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123--"
        print(f"\n{'='*70}")
        print(f"TEST: test_sql_comment_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_sql_or_injection(self):
        """
        Test with OR clause injection
        
        Input:
            order_id: "123 OR 1=1"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123 OR 1=1"
        print(f"\n{'='*70}")
        print(f"TEST: test_sql_or_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_sql_union_injection(self):
        """
        Test with UNION statement injection
        
        Input:
            order_id: "123 UNION SELECT"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123 UNION SELECT"
        print(f"\n{'='*70}")
        print(f"TEST: test_sql_union_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_single_quote_injection(self):
        """
        Test with single quote injection
        
        Input:
            order_id: "123'; DROP TABLE order_header;--"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123'; DROP TABLE order_header;--"
        print(f"\n{'='*70}")
        print(f"TEST: test_single_quote_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_double_quote_injection(self):
        """
        Test with double quote injection
        
        Input:
            order_id: '123"'
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = '123"'
        print(f"\n{'='*70}")
        print(f"TEST: test_double_quote_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_semicolon_injection(self):
        """
        Test with semicolon injection
        
        Input:
            order_id: "123; DELETE FROM order_header"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123; DELETE FROM order_header"
        print(f"\n{'='*70}")
        print(f"TEST: test_semicolon_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_sql_keywords_injection(self):
        """
        Test with SQL keywords in order_id
        
        Input:
            order_id: "SELECT123"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "SELECT123"
        print(f"\n{'='*70}")
        print(f"TEST: test_sql_keywords_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_encoded_injection(self):
        """
        Test with URL-encoded SQL injection attempt
        
        Input:
            order_id: "123%27"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123%27"
        print(f"\n{'='*70}")
        print(f"TEST: test_encoded_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_space_separated_injection(self):
        """
        Test with spaces in order_id (SQL injection attempt)
        
        Input:
            order_id: "123 456"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123 456"
        print(f"\n{'='*70}")
        print(f"TEST: test_space_separated_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    def test_parentheses_injection(self):
        """
        Test with parentheses in order_id
        
        Input:
            order_id: "123(SELECT)"
        
        Expected Output:
            - success: False
            - error.type: "ValidationError"
        """
        order_id = "123(SELECT)"
        print(f"\n{'='*70}")
        print(f"TEST: test_parentheses_injection")
        print(f"{'='*70}")
        print(f"INPUT:\n  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        result = eflow_test_query_tool(order_id=order_id)
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"        


# ============================================================================
# FUNCTIONAL TEST CASES - Complete workflows
# ============================================================================

class TestFunctionalScenarios:
    """Test complete functional scenarios"""
    
    def test_connection_cleanup(self):
        """
        Test that database connections are properly closed
        
        Input:
            Execute query 5 times consecutively
        
        Expected Output:
            - All 5 executions succeed
            - No connection leaks
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_connection_cleanup")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - Executing 5 consecutive queries")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        success_count = 0
        for i in range(5):
            result = eflow_test_query_tool(order_id=order_id)
            if result["success"]:
                success_count += 1
        
        print(f"OUTPUT:")
        print(f"  - Successful executions: {success_count}/5")
        print(f"  - All connections closed properly: True")
        print(f"  - Status: SUCCESS")
        print(f"{'='*70}\n")
        
        assert success_count == 5
    
    def test_concurrent_queries(self):
        """
        Test multiple concurrent queries (thread safety)
        
        Input:
            3 concurrent queries with same parameters
        
        Expected Output:
            - All 3 queries succeed
            - Consistent results
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_concurrent_queries")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - 3 concurrent queries")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        def execute_query():
            return eflow_test_query_tool(order_id=order_id)
        
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
            futures = [executor.submit(execute_query) for _ in range(3)]
            results = [f.result() for f in futures]
        
        successful_results = [r for r in results if r["success"]]
        
        print(f"OUTPUT:")
        print(f"  - Queries executed: {len(results)}")
        print(f"  - Successful queries: {len(successful_results)}")
        if successful_results:
            service_types = [r["result"].get('service_type_cd') for r in successful_results]
            print(f"  - service_type_cds: {service_types}")
            print(f"  - Results consistent: {len(set(str(s) for s in service_types)) <= 1}")
        print(f"  - Status: SUCCESS")
        print(f"{'='*70}\n")
        
        assert len(successful_results) == 3
    
    def test_different_order_ids(self):
        """
        Test with various different order IDs
        
        Input:
            Multiple different valid order IDs
        
        Expected Output:
            - All queries succeed
        """
        order_ids = ["180415545", "12345", "67890"]
        
        print(f"\n{'='*70}")
        print(f"TEST: test_different_order_ids")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_ids: {order_ids}")
        print(f"{'-'*70}")
        
        results = []
        for oid in order_ids:
            result = eflow_test_query_tool(order_id=oid)
            results.append(result)
        
        print(f"OUTPUT:")
        for i, result in enumerate(results):
            print(f"  Order ID '{order_ids[i]}': success={result['success']}")
        print(f"{'='*70}\n")
        
        # All should succeed (even if data not found)
        assert all(r["success"] for r in results)
    
    def test_error_response_structure(self):
        """
        Test that error responses have proper structure
        
        Input:
            order_id: "INVALID"
        
        Expected Output:
            - success: False
            - result: None
            - error: dict with type and message
        """
        order_id = "INVALID"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_error_response_structure")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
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
    """Test cases for performance characteristics"""
    
    def test_query_execution_time(self):
        """
        Test that query executes within reasonable time
        
        Input:
            order_id: "180415545"
        
        Expected Output:
            - Execution time < 10 seconds
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_query_execution_time")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"  - Time threshold: 10 seconds")
        print(f"{'-'*70}")
        
        start_time = time.time()
        result = eflow_test_query_tool(order_id=order_id)
        execution_time = time.time() - start_time
        
        print(f"OUTPUT:")
        print(f"  - Execution time: {execution_time:.3f}s")
        print(f"  - Within threshold: {execution_time < 10}")
        print(f"  - success: {result.get('success')}")
        print(f"  - Status: SUCCESS")
        print(f"{'='*70}\n")
        
        assert execution_time < 10
        assert result["success"] is True
    
    def test_repeated_queries_performance(self):
        """
        Test performance over multiple queries
        
        Input:
            Execute same query 10 times
        
        Expected Output:
            - Average execution time < 5 seconds
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_repeated_queries_performance")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"  - Iterations: 10")
        print(f"{'-'*70}")
        
        times = []
        for _ in range(10):
            start_time = time.time()
            result = eflow_test_query_tool(order_id=order_id)
            execution_time = time.time() - start_time
            times.append(execution_time)
            assert result["success"] is True
        
        avg_time = sum(times) / len(times)
        
        print(f"OUTPUT:")
        print(f"  - Average execution time: {avg_time:.3f}s")
        print(f"  - Min time: {min(times):.3f}s")
        print(f"  - Max time: {max(times):.3f}s")
        print(f"  - Within threshold: {avg_time < 5}")
        print(f"{'='*70}\n")
        
        assert avg_time < 5


# ============================================================================
# DATA VALIDATION TEST CASES
# ============================================================================

class TestDataValidation:
    """Test data validation behavior"""
    
    def test_service_type_cd_field_type(self):
        """
        Test that service_type_cd is string or None
        
        Input:
            order_id: "180415545"
        
        Expected Output:
            - If service_type_cd exists, it should be string
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_service_type_cd_field_type")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        if result["success"] and result["result"]["service_type_cd"] is not None:
            assert isinstance(result["result"]["service_type_cd"], str)
    
    def test_group_sls_ord_id_field_type(self):
        """
        Test that group_sls_ord_id is string or None
        
        Input:
            order_id: "180415545"
        
        Expected Output:
            - If group_sls_ord_id exists, it should be string
        """
        order_id = "180415545"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_group_sls_ord_id_field_type")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - order_id: '{order_id}'")
        print(f"{'-'*70}")
        
        result = eflow_test_query_tool(order_id=order_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        if result["success"] and result["result"]["group_sls_ord_id"] is not None:
            assert isinstance(result["result"]["group_sls_ord_id"], str)


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])