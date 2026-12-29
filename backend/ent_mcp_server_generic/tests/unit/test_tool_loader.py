"""Unit tests for src/tool_loader.py.

Exercises the dynamic tool loader against a temporary directory (no real
tools, no network). Verifies file selection rules, successful module
execution, error isolation, and directory creation.
"""
import sys
from unittest.mock import patch

import pytest

from src import tool_loader

pytestmark = pytest.mark.unit


@pytest.fixture
def cleanup_dynamic_modules():
    """Remove any ``_dynamic_tool__*`` entries this test added to sys.modules."""
    before = {k for k in sys.modules if k.startswith("_dynamic_tool__")}
    yield
    for key in list(sys.modules):
        if key.startswith("_dynamic_tool__") and key not in before:
            sys.modules.pop(key, None)


@pytest.fixture
def mock_tool_enabled():
    """Mock is_tool_enabled to always return True for testing."""
    with patch("src.tool_loader.is_tool_enabled", return_value=True):
        yield


class TestLoadAllTools:
    def test_loads_valid_module_and_runs_it(self, tmp_path, cleanup_dynamic_modules, mock_tool_enabled):
        (tmp_path / "good_tool.py").write_text("LOADED = True\n", encoding="utf-8")

        loaded = tool_loader.load_all_tools(str(tmp_path))

        assert loaded == ["_dynamic_tool__good_tool"]
        # The module body actually executed (decorators would have run here).
        assert sys.modules["_dynamic_tool__good_tool"].LOADED is True

    def test_skips_init_and_non_python_files(self, tmp_path, cleanup_dynamic_modules, mock_tool_enabled):
        (tmp_path / "__init__.py").write_text("X = 1\n", encoding="utf-8")
        (tmp_path / "notes.txt").write_text("ignore me\n", encoding="utf-8")
        (tmp_path / "real_tool.py").write_text("Y = 2\n", encoding="utf-8")

        loaded = tool_loader.load_all_tools(str(tmp_path))

        assert loaded == ["_dynamic_tool__real_tool"]

    def test_broken_module_is_isolated(self, tmp_path, cleanup_dynamic_modules, mock_tool_enabled):
        (tmp_path / "ok_tool.py").write_text("OK = 1\n", encoding="utf-8")
        (tmp_path / "bad_tool.py").write_text(
            "raise RuntimeError('boom')\n", encoding="utf-8"
        )

        loaded = tool_loader.load_all_tools(str(tmp_path))

        # The good module still loads; the broken one is skipped, not fatal.
        assert "_dynamic_tool__ok_tool" in loaded
        assert "_dynamic_tool__bad_tool" not in loaded

    def test_empty_directory_returns_empty_list(self, tmp_path, mock_tool_enabled):
        assert tool_loader.load_all_tools(str(tmp_path)) == []

    def test_creates_missing_directory(self, tmp_path, mock_tool_enabled):
        target = tmp_path / "does_not_exist_yet"
        assert not target.exists()

        result = tool_loader.load_all_tools(str(target))

        assert result == []
        assert target.exists()
