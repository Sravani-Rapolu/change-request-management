"""Unit tests for src/config/tool_config_loader.py.

Reads the real, checked-in tools.yaml (deterministic, no network). Verifies the
cached loader, per-tool lookup, KeyError on unknown tools, and cache reload.
"""
import pytest

from src.config import tool_config_loader as tcl

pytestmark = pytest.mark.unit


class TestGetToolConfig:
    def test_returns_config_block_for_known_tool(self):
        cfg = tcl.get_tool_config("casper_get_service_details")

        # Expected host depends on the active environment (APP_ENV), which
        # defaults to "prod" when unset (see config.py) — derive it from the
        # same tools.yaml block instead of hardcoding one environment.
        active_env = tcl._resolve_env()
        all_cfg = tcl._load_tools_yaml()
        expected_host = (
            all_cfg["casper_get_service_details"]["environments"][active_env]["database"]["host"]
        )

        assert isinstance(cfg, dict)
        assert cfg["database"]["host"] == expected_host
        assert cfg["database"]["port"] == 1521

    def test_unknown_tool_raises_keyerror_listing_available(self):
        with pytest.raises(KeyError) as excinfo:
            tcl.get_tool_config("does_not_exist")

        message = str(excinfo.value)
        assert "does_not_exist" in message
        # Error should enumerate real tools to aid debugging.
        assert "casper_get_service_details" in message


class TestLoaderCaching:
    def test_load_is_cached_returns_same_object(self):
        first = tcl._load_tools_yaml()
        second = tcl._load_tools_yaml()
        assert first is second

    def test_reload_clears_cache_and_returns_fresh_mapping(self):
        before = tcl._load_tools_yaml()
        reloaded = tcl.reload_tools_yaml()

        assert isinstance(reloaded, dict)
        # Cache was cleared, so a new object is built.
        assert reloaded is not before
        assert "casper_get_service_details" in reloaded
