"""Unit tests for src/mcp_instance.py."""
import pytest
from fastmcp import FastMCP

from src.mcp_instance import mcp

pytestmark = [pytest.mark.unit]


def test_mcp_is_a_fastmcp_instance():
    assert isinstance(mcp, FastMCP)


def test_mcp_name_and_instructions():
    assert mcp.name == "ENT DISCO MCP SERVER"
    assert mcp.instructions == "MCP Server for EOPS Disconnect Tools"


def test_mcp_import_returns_same_instance():
    """Tool modules importing ``mcp`` must share one instance for tool registration."""
    from src.mcp_instance import mcp as mcp_again

    assert mcp_again is mcp
