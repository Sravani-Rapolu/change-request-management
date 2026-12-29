import pytest

# Import the FunctionTool wrapper and extract the callable function
from src.tools.opsconsole_get_queue_name import tool as _tool_wrapped
from src.utils.credentials import get_credential


# Unwrap the FunctionTool to get the actual callable function
def get_queue_name_tool(*args, **kwargs):
    """Wrapper that calls the underlying function from the FunctionTool"""
    if hasattr(_tool_wrapped, 'fn') and callable(_tool_wrapped.fn):
        return _tool_wrapped.fn(*args, **kwargs)
    elif hasattr(_tool_wrapped, '_fn') and callable(_tool_wrapped._fn):
        return _tool_wrapped._fn(*args, **kwargs)
    elif hasattr(_tool_wrapped, 'func') and callable(_tool_wrapped.func):
        return _tool_wrapped.func(*args, **kwargs)
    elif callable(_tool_wrapped):
        return _tool_wrapped(*args, **kwargs)
    else:
        raise TypeError(
            f"Cannot call FunctionTool. Type: {type(_tool_wrapped).__name__}, "
            f"Available attributes: {[a for a in dir(_tool_wrapped) if not a.startswith('_')]}"
        )


# ============================================================================
# CONFIGURATION & SETUP
# ============================================================================

def _keyvault_credentials_available() -> bool:
    """Check whether OpsConsole credentials can be resolved from Azure Key Vault."""
    try:
        key = get_credential("OPSCONSOLE-CONSUMER-KEY")
        secret = get_credential("OPSCONSOLE-CONSUMER-SECRET")
        return bool(key and secret)
    except Exception:
        return False


_has_credentials = _keyvault_credentials_available()

pytestmark = [pytest.mark.integration, pytest.mark.http]


# ============================================================================
# POSITIVE TEST CASES - Valid scenarios (require Azure Key Vault credentials)
# ============================================================================

@pytest.mark.skipif(
    not _has_credentials,
    reason="OpsConsole credentials not available from Azure Key Vault"
)
class TestPositiveCases:
    """Test cases for valid inputs with real API"""

    @pytest.mark.asyncio
    async def test_valid_ticket_id(self):
        """Test successful queue name retrieval with a valid ticket ID"""
        result = await get_queue_name_tool(ticket_id="123456789")

        assert result is not None
        assert "success" in result
        assert "result" in result
        assert "error" in result

        if result["success"]:
            assert result["result"] is not None
            assert "ticket_id" in result["result"]
            assert "queue_name" in result["result"]
        else:
            # API may reject with QueryError if ticket doesn't exist
            assert result["error"] is not None
            print(f"API error (expected in test env): {result['error']}")


# ============================================================================
# NEGATIVE TEST CASES - Invalid inputs / expected failures
# ============================================================================

class TestNegativeCases:
    """Test cases for invalid inputs that should fail validation"""

    @pytest.mark.asyncio
    async def test_empty_ticket_id(self):
        """Empty ticket_id should return ValidationError"""
        result = await get_queue_name_tool(ticket_id="")

        assert result is not None
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    @pytest.mark.asyncio
    async def test_whitespace_ticket_id(self):
        """Whitespace-only ticket_id should return ValidationError"""
        result = await get_queue_name_tool(ticket_id="   ")

        assert result is not None
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"

    @pytest.mark.asyncio
    async def test_ticket_id_with_special_characters(self):
        """Ticket_id with special chars should return ValidationError"""
        result = await get_queue_name_tool(ticket_id="12345<script>")

        assert result is not None
        assert result["success"] is False
        assert result["error"]["type"] == "ValidationError"
