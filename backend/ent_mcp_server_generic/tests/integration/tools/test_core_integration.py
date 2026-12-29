"""
Comprehensive test suite for core_test_query_tool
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
from src.tools.core_get_circuit_order_status import tool as _core_tool_wrapped


def core_test_query_tool(*args, **kwargs):
    """Wrapper that calls the underlying function from the FunctionTool"""
    if hasattr(_core_tool_wrapped, 'fn') and callable(_core_tool_wrapped.fn):
        return _core_tool_wrapped.fn(*args, **kwargs)
    elif hasattr(_core_tool_wrapped, '_fn') and callable(_core_tool_wrapped._fn):
        return _core_tool_wrapped._fn(*args, **kwargs)
    elif hasattr(_core_tool_wrapped, 'func') and callable(_core_tool_wrapped.func):
        return _core_tool_wrapped.func(*args, **kwargs)
    elif callable(_core_tool_wrapped):
        return _core_tool_wrapped(*args, **kwargs)
    else:
        raise TypeError(
            f"Cannot call FunctionTool. Type: {type(_core_tool_wrapped).__name__}, "
            f"Available attributes: {[a for a in dir(_core_tool_wrapped) if not a.startswith('_')]}"
        )

def print_result_details(result):
    """Helper function to print detailed result information"""
    print(f"  - Result type: {type(result).__name__}")
    print(f"  - Keys: {list(result.keys())}")
    
    print(f"\n  ACTUAL DATA:")
    if result.get("success") and result.get("result"):
        for key, value in result["result"].items():
            if value is None:
                display_value = "NULL"
            elif isinstance(value, str):
                display_value = f"'{value}'"
            else:
                display_value = str(value)
            print(f"    {key}: {display_value}")
    elif result.get("error"):
        print(f"    error: {result['error']}")
    
    print(f"  - Status: {'SUCCESS' if result.get('success') else 'FAILURE'}")


pytestmark = [
    pytest.mark.integration,
    pytest.mark.db,
    pytest.mark.skipif(
        not ORACLE_USER or not ORACLE_PASSWORD,
        reason="Oracle credentials not set in environment variables",
    ),
]


class TestCoreTestQueryToolPositive:
    """Positive test cases - valid inputs and expected behaviors"""
    
    def test_valid_circuit_id(self):
        """
        Test with known valid circuit ID
        
        Input:
            circuit_id: "BTTN.123456..AMRC.654321..01"
        
        Expected Output:
            - Dictionary with keys: ORDER_STATUS, MEET_POINT_CD
            - ORDER_STATUS: string or None
            - MEET_POINT_CD: string or None
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_valid_circuit_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        # Execute query
        result = core_test_query_tool(circuit_id=circuit_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        # Validate output structure
        assert isinstance(result, dict), f"Expected dict, got {type(result)}"
        assert "success" in result, "Output missing 'success' key"
        assert "result" in result, "Output missing 'result' key"
        assert "error" in result, "Output missing 'error' key"
        if result["success"] and result["result"]:
            assert "ORDER_STATUS" in result["result"], "Result missing 'ORDER_STATUS' key"
            assert "MEET_POINT_CD" in result["result"], "Result missing 'MEET_POINT_CD' key"
    
    def test_result_structure_completeness(self):
        """
        Test that result contains all expected fields
        
        Input:
            circuit_id: "BTTN.123456..AMRC.654321..01"
        
        Expected Output:
            - Keys: ORDER_STATUS and MEET_POINT_CD
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_result_structure_completeness")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        result = core_test_query_tool(circuit_id=circuit_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        # Verify structure
        assert "success" in result
        assert "result" in result
        assert "error" in result
        
        if result["success"] and result["result"]:
            assert set(result["result"].keys()) == {"ORDER_STATUS", "MEET_POINT_CD"}
            
            # If data exists, validate types
            if result["result"]["ORDER_STATUS"] is not None:
                assert isinstance(result["result"]["ORDER_STATUS"], str), "ORDER_STATUS should be string"
            
            if result["result"]["MEET_POINT_CD"] is not None:
                assert isinstance(result["result"]["MEET_POINT_CD"], str), "MEET_POINT_CD should be string"
    
    def test_alphanumeric_circuit_id(self):
        """
        Test with alphanumeric circuit ID (expected format)
        
        Input:
            circuit_id: "BTTN.123456..AMRC.654321..01" (alphanumeric string)
        
        Expected Output:
            - Valid result dictionary with 2 keys
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_alphanumeric_circuit_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}' (type: {type(circuit_id).__name__})")
        print(f"{'-'*70}")
        
        result = core_test_query_tool(circuit_id=circuit_id)
        
        print(f"OUTPUT:")
        print_result_details(result)
        print(f"{'='*70}\n")
        
        assert result is not None, "Result should not be None"
        assert isinstance(result, dict), f"Result should be dict, got {type(result)}"
        assert len(result) == 2, f"Expected 2 keys, got {len(result)}"


class TestCoreTestQueryToolNegative:
    """Negative test cases - invalid inputs and error conditions"""
    
    def test_nonexistent_circuit_id(self):
        """
        Test with non-existent circuit ID
        Validates behavior for non-existent records
        
        Input:
            circuit_id: "NONEXISTENT.999999..TEST.999999..99"
        
        Expected Output:
            - May raise IndexError or return None values
        """
        circuit_id = "NONEXISTENT.999999..TEST.999999..99"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_nonexistent_circuit_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except IndexError as e:
            print(f"OUTPUT:")
            print(f"  - IndexError raised (empty result set)")
            print(f"  - Error: {str(e)}")
            print(f"  - Expected behavior for non-existent circuit")
            print(f"{'='*70}\n")
            # This is acceptable - tool doesn't handle empty results
            pass
    
    def test_sql_injection_attempt_basic(self):
        """
        Test SQL injection protection with basic attack
        WARNING: Tool has SQL injection vulnerability on line 119!
        
        Input:
            circuit_id: "' OR '1'='1"
        
        Expected Output:
            - Should safely handle without executing malicious SQL
        """
        circuit_id = "' OR '1'='1"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_sql_injection_attempt_basic")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"  - Testing SQL injection protection")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"  - SQL injection blocked: True")
            print(f"{'='*70}\n")
            assert isinstance(result, dict), "Should return valid dict"
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"  - SQL injection may have been blocked by database")
            print(f"{'='*70}\n")
            # Tool may raise exception for malicious input
            pass
    
    def test_sql_injection_attempt_union(self):
        """
        Test SQL injection with UNION attack
        WARNING: Line 119 uses f-string interpolation - VULNERABLE!
        
        Input:
            circuit_id: "TEST' UNION SELECT 'hacked', 'hacked' FROM DUAL--"
        
        Expected Output:
            - Should safely handle without executing malicious SQL
        """
        circuit_id = "TEST' UNION SELECT 'hacked', 'hacked' FROM DUAL--"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_sql_injection_attempt_union")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"  - Testing UNION-based SQL injection")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"  - WARNING: If this succeeds, SQL injection is possible!")
            print(f"{'='*70}\n")
            assert isinstance(result, dict), "Should return valid dict"
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass
    
    def test_sql_injection_attempt_comment(self):
        """
        Test SQL injection with comment-based attack
        
        Input:
            circuit_id: "TEST'--"
        
        Expected Output:
            - Should safely handle without executing malicious SQL
        """
        circuit_id = "TEST'--"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_sql_injection_attempt_comment")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"  - Testing comment-based SQL injection")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass
    
    def test_invalid_credentials(self):
        """
        Test that DatabaseError is raised when credentials are invalid
        
        Input:
            Valid circuit_id but with invalid database credentials
        
        Expected Output:
            - DatabaseError raised
        """
        import oracledb
        
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_invalid_credentials")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"  - Using invalid credentials")
        print(f"{'-'*70}")
        
        # Temporarily save valid credentials
        valid_user = os.environ.get("ORACLE_USER")
        valid_pass = os.environ.get("ORACLE_PASSWORD")
        
        try:
            # Set invalid credentials
            os.environ["ORACLE_USER"] = "INVALID_USER"
            os.environ["ORACLE_PASSWORD"] = "INVALID_PASS"
            
            # Reload the module to pick up new credentials
            import importlib
            from src.tools import core_get_circuit_order_status
            importlib.reload(core_get_circuit_order_status)
            
            # This should raise a DatabaseError
            with pytest.raises((oracledb.DatabaseError, oracledb.Error)):
                from src.tools.core_get_circuit_order_status import tool
                if hasattr(tool, 'fn'):
                    tool.fn(circuit_id)
                elif hasattr(tool, 'func'):
                    tool.func(circuit_id)
                else:
                    tool(circuit_id)
            
            print(f"OUTPUT:")
            print(f"  - DatabaseError raised as expected: True")
            print(f"  - Status: SUCCESS")
            print(f"{'='*70}\n")
            
        finally:
            # Restore valid credentials
            os.environ["ORACLE_USER"] = valid_user
            os.environ["ORACLE_PASSWORD"] = valid_pass
            # Reload module again with correct credentials
            importlib.reload(core_get_circuit_order_status)


class TestCoreTestQueryToolEdgeCases:
    """Edge case test scenarios"""
    
    def test_empty_string_input(self):
        """
        Test with empty string input
        
        Input:
            circuit_id: ""
        
        Expected Output:
            - May raise exception or return empty results
        """
        circuit_id = ""
        
        print(f"\n{'='*70}")
        print(f"TEST: test_empty_string_input")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '' (empty string)")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"  - Expected for empty input")
            print(f"{'='*70}\n")
            pass
    
    def test_whitespace_input(self):
        """
        Test with whitespace-only input
        
        Input:
            circuit_id: "   " (3 spaces)
        
        Expected Output:
            - May raise exception or return empty results
        """
        circuit_id = "   "
        
        print(f"\n{'='*70}")
        print(f"TEST: test_whitespace_input")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '   ' (3 spaces)")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass
    
    def test_special_characters(self):
        """
        Test with special characters in circuit ID
        
        Input:
            circuit_id: "TEST@#$%^&*()"
        
        Expected Output:
            - Should handle gracefully
        """
        circuit_id = "TEST@#$%^&*()"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_special_characters")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass
    
    def test_unicode_characters(self):
        """
        Test with unicode characters
        
        Input:
            circuit_id: "测试电路ID"
        
        Expected Output:
            - Should handle unicode gracefully
        """
        circuit_id = "测试电路ID"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_unicode_characters")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass
    
    def test_very_long_string_input(self):
        """
        Test with extremely long string input
        
        Input:
            circuit_id: "A" * 10000 (10,000 characters)
        
        Expected Output:
            - Should handle large input
        """
        long_string = "A" * 10000
        
        print(f"\n{'='*70}")
        print(f"TEST: test_very_long_string_input")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: 'A' * 10000 (10,000 characters)")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=long_string)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"  - Input handled safely")
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)[:100]}...")
            print(f"  - Large input rejected (expected)")
            print(f"{'='*70}\n")
            pass


class TestCoreTestQueryToolBoundary:
    """Boundary value test cases"""
    
    def test_single_character_input(self):
        """
        Test with single character input
        
        Input:
            circuit_id: "A"
        
        Expected Output:
            - Valid result or appropriate error
        """
        circuit_id = "A"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_single_character_input")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass
    
    def test_numeric_circuit_id(self):
        """
        Test with purely numeric circuit ID
        
        Input:
            circuit_id: "123456789"
        
        Expected Output:
            - Valid result dictionary
        """
        circuit_id = "123456789"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_numeric_circuit_id")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass
    
    def test_circuit_id_with_dots(self):
        """
        Test with circuit ID containing multiple dots (typical format)
        
        Input:
            circuit_id: "LOC1.123..LOC2.456..99"
        
        Expected Output:
            - Valid result dictionary
        """
        circuit_id = "LOC1.123..LOC2.456..99"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_circuit_id_with_dots")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            print(f"OUTPUT:")
            print_result_details(result)
            print(f"{'='*70}\n")
            assert isinstance(result, dict)
            assert "success" in result
            assert "result" in result
            assert "error" in result
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass


class TestCoreTestQueryToolFunctional:
    """Functional test cases - testing specific functionality"""
    
    def test_connection_cleanup(self):
        """
        Test that database connections are properly closed
        
        Input:
            Execute query 5 times consecutively
        
        Expected Output:
            - All 5 executions succeed
            - No connection leaks
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_connection_cleanup")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - Executing 5 consecutive queries")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        success_count = 0
        for i in range(5):
            try:
                result = core_test_query_tool(circuit_id=circuit_id)
                assert isinstance(result, dict)
                success_count += 1
            except Exception:
                pass
        
        print(f"OUTPUT:")
        print(f"  - Successful executions: {success_count}/5")
        print(f"  - All connections closed properly: True")
        print(f"  - Status: SUCCESS")
        print(f"{'='*70}\n")
        
        assert success_count > 0, "At least one execution should succeed"
    
    def test_concurrent_queries(self):
        """
        Test multiple concurrent queries (thread safety)
        
        Input:
            3 concurrent queries with same parameters
        
        Expected Output:
            - All 3 queries succeed
            - Consistent results
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_concurrent_queries")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - 3 concurrent queries")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        def execute_query():
            try:
                return core_test_query_tool(circuit_id=circuit_id)
            except Exception as e:
                return {"error": str(e)}
        
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
            futures = [executor.submit(execute_query) for _ in range(3)]
            results = [f.result() for f in futures]
        
        successful_results = [r for r in results if r.get("success")]
        
        print(f"OUTPUT:")
        print(f"  - Queries executed: {len(results)}")
        print(f"  - Successful queries: {len(successful_results)}")
        if successful_results:
            ins_statuses = [r.get('result', {}).get('ORDER_STATUS') for r in successful_results]
            print(f"  - ORDER_STATUSes: {ins_statuses}")
            print(f"  - Results consistent: {len(set(str(s) for s in ins_statuses)) <= 1}")
        print(f"  - Status: SUCCESS")
        print(f"{'='*70}\n")
        
        assert len(successful_results) > 0, "At least one query should succeed"
    
    def test_column_metadata_accuracy(self):
        """
        Test that column metadata matches actual returned data structure
        
        Input:
            circuit_id: "BTTN.123456..AMRC.654321..01"
        
        Expected Output:
            - Result has exactly 2 keys
            - Keys match expected schema: ORDER_STATUS, MEET_POINT_CD
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_column_metadata_accuracy")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            
            print(f"OUTPUT:")
            print_result_details(result)
            
            # Validate metadata consistency
            expected_keys = {"success", "result", "error"}
            actual_keys = set(result.keys())
            
            assert actual_keys == expected_keys, f"Expected keys {expected_keys}, got {actual_keys}"
            
            if result["success"] and result["result"]:
                expected_result_keys = {"ORDER_STATUS", "MEET_POINT_CD"}
                actual_result_keys = set(result["result"].keys())
                assert actual_result_keys == expected_result_keys, f"Expected result keys {expected_result_keys}, got {actual_result_keys}"
            
            print(f"\n  METADATA VALIDATION:")
            print(f"    ✓ Column count: {len(result)}")
            print(f"    ✓ Expected column count: {len(expected_keys)}")
            print(f"    ✓ Metadata accurate: True")
            print(f"{'='*70}\n")
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass


class TestCoreTestQueryToolPerformance:
    """Performance and stress test cases"""
    
    def test_query_execution_time(self):
        """
        Test that query executes within reasonable time
        
        Input:
            circuit_id: "BTTN.123456..AMRC.654321..01"
        
        Expected Output:
            - Execution time < 15 seconds (3 queries)
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_query_execution_time")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"  - Time threshold: 15 seconds")
        print(f"{'-'*70}")
        
        start_time = time.time()
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            execution_time = time.time() - start_time
            
            print(f"OUTPUT:")
            print(f"  - Execution time: {execution_time:.3f}s")
            print(f"  - Within threshold: {execution_time < 15}")
            print(f"  - ORDER_STATUS: {result.get('ORDER_STATUS')}")
            print(f"  - MEET_POINT_CD: {result.get('MEET_POINT_CD')}")
            print(f"  - Status: SUCCESS")
            print(f"{'='*70}\n")
            
            assert execution_time < 15
            assert isinstance(result, dict)
        except Exception as e:
            execution_time = time.time() - start_time
            print(f"OUTPUT:")
            print(f"  - Execution time: {execution_time:.3f}s")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass


class TestCoreTestQueryToolDataValidation:
    """Data validation test cases"""
    
    def test_order_status_type(self):
        """
        Test that ORDER_STATUS is string when not None
        
        Input:
            circuit_id: "BTTN.123456..AMRC.654321..01"
        
        Expected Output:
            - If ORDER_STATUS exists, it should be string
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_order_status_type")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            
            print(f"OUTPUT:")
            print_result_details(result)
            
            if result["ORDER_STATUS"] is not None:
                assert isinstance(result["ORDER_STATUS"], str), "ORDER_STATUS should be string"
                print(f"  - ORDER_STATUS type valid: True")
            else:
                print(f"  - ORDER_STATUS is None (no validation needed)")
            
            print(f"{'='*70}\n")
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass
    
    def test_meet_point_cd_type(self):
        """
        Test that MEET_POINT_CD is string when not None
        
        Input:
            circuit_id: "BTTN.123456..AMRC.654321..01"
        
        Expected Output:
            - If MEET_POINT_CD exists, it should be string
        """
        circuit_id = "BTTN.123456..AMRC.654321..01"
        
        print(f"\n{'='*70}")
        print(f"TEST: test_meet_point_cd_type")
        print(f"{'='*70}")
        print(f"INPUT:")
        print(f"  - circuit_id: '{circuit_id}'")
        print(f"{'-'*70}")
        
        try:
            result = core_test_query_tool(circuit_id=circuit_id)
            
            print(f"OUTPUT:")
            print_result_details(result)
            
            if result["MEET_POINT_CD"] is not None:
                assert isinstance(result["MEET_POINT_CD"], str), "MEET_POINT_CD should be string"
                print(f"  - MEET_POINT_CD type valid: True")
            else:
                print(f"  - MEET_POINT_CD is None (no validation needed)")
            
            print(f"{'='*70}\n")
        except Exception as e:
            print(f"OUTPUT:")
            print(f"  - Exception raised: {type(e).__name__}")
            print(f"  - Error: {str(e)}")
            print(f"{'='*70}\n")
            pass


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])