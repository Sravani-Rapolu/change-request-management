"""Centralized loader for config/tools.yaml.

Usage in any tool module:

    from src.config.tool_config_loader import get_tool_config
    cfg = get_tool_config("casper_get_service_details")
    host = cfg["database"]["host"]
    query = cfg["query"]

The YAML file is read once and cached for the lifetime of the process.

Environment-specific values
---------------------------
A tool block may contain an ``environments`` mapping whose keys are the
supported environments (``development``, ``nonprod``, ``prod``). The block for
the active environment (resolved from the ``APP_ENV`` variable, matching the
logic in ``config.py``) is deep-merged over the tool's base config, and the
``environments`` key is removed. This lets shared values (SQL queries, ports,
secret names) live once while env-varying values (hosts, URLs, service names)
are overridden per environment. Callers see a fully resolved config and need
no changes.

Example::

    casper_get_service_details:
      database:
        port: 1521
        user_secret_name: "..."
      environments:
        development:
          database:
            host: "dev-host"
            service_name: "svc_dev"
        prod:
          database:
            host: "prod-host"
            service_name: "svc_prod"
"""

import copy
import logging
import yaml
from pathlib import Path
from functools import lru_cache
from typing import Any, Dict

from .config import ENV

logger = logging.getLogger(__name__)

_TOOLS_YAML_PATH = Path(__file__).parent / "tools.yaml"

_ENV_KEY = "environments"


def _resolve_env() -> str:
    """Resolve the active environment name from ``config.ENV``.

    Reuses the ``ENV`` value from ``config.py`` so the same variable drives
    both Python config selection and tools.yaml environment resolution.
    """
    if ENV in ("prod", "production"):
        return "prod"
    if ENV == "nonprod":
        return "nonprod"
    return "development"


def _deep_merge(base: Dict[str, Any], override: Dict[str, Any]) -> Dict[str, Any]:
    """Recursively merge *override* into *base*, returning a new dict."""
    result = copy.deepcopy(base)
    for key, value in override.items():
        if (
            key in result
            and isinstance(result[key], dict)
            and isinstance(value, dict)
        ):
            result[key] = _deep_merge(result[key], value)
        else:
            result[key] = copy.deepcopy(value)
    return result


@lru_cache(maxsize=1)
def _load_tools_yaml() -> Dict[str, Any]:
    """Read and parse the tools.yaml file (cached after first call)."""
    path = _TOOLS_YAML_PATH
    if not path.exists():
        raise FileNotFoundError(f"tools.yaml not found at {path}")
    logger.info("Loading tools.yaml from %s", path)
    with open(path, "r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    if not isinstance(data, dict):
        raise ValueError(f"tools.yaml root must be a mapping, got {type(data).__name__}")
    return data


def get_tool_config(tool_name: str) -> Dict[str, Any]:
    """Return the environment-resolved configuration block for *tool_name*.

    The active environment (from ``APP_ENV``) is applied by deep-merging the
    tool's ``environments.<env>`` block over its base config.

    Args:
        tool_name: Top-level key in tools.yaml (e.g. ``"casper_get_service_details"``).

    Returns:
        The corresponding dictionary of configuration values, with
        environment-specific overrides applied.

    Raises:
        KeyError: If the tool_name is not present in tools.yaml.
    """
    all_cfg = _load_tools_yaml()
    if tool_name not in all_cfg:
        available = ", ".join(sorted(all_cfg.keys()))
        raise KeyError(
            f"Tool '{tool_name}' not found in tools.yaml. Available tools: {available}"
        )

    tool_cfg = all_cfg[tool_name]
    if not isinstance(tool_cfg, dict) or _ENV_KEY not in tool_cfg:
        return tool_cfg

    env = _resolve_env()
    base = {k: v for k, v in tool_cfg.items() if k != _ENV_KEY}
    env_overrides = tool_cfg.get(_ENV_KEY, {}) or {}
    override = env_overrides.get(env)
    if override is None:
        logger.warning(
            "Tool '%s' has no '%s' section for environment '%s'; using base config.",
            tool_name, _ENV_KEY, env,
        )
        return base
    return _deep_merge(base, override)


def is_tool_enabled(tool_name: str) -> bool:
    """Return whether *tool_name* is enabled for the active environment."""
    all_cfg = _load_tools_yaml()
    if tool_name not in all_cfg:
        # tools.yaml is the authoritative registry — warn and block unlisted tools
        logger.warning("Tool '%s' has no entry in tools.yaml; skipping.", tool_name)
        return False
    cfg = get_tool_config(tool_name)
    return bool(cfg.get("enabled", False))


def reload_tools_yaml() -> Dict[str, Any]:
    """Force-reload tools.yaml (clears the cache).

    Useful for tests or hot-reloading during development.
    """
    _load_tools_yaml.cache_clear()
    return _load_tools_yaml()
