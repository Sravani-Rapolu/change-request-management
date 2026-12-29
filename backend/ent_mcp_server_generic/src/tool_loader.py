import os, sys, importlib, importlib.util
from src.config.tool_config_loader import is_tool_enabled

def load_all_tools(tools_dir=None) -> list[str]:
    base_dir = os.path.dirname(__file__)
    tools_dir = tools_dir or os.path.join(base_dir, "tools")
    os.makedirs(tools_dir, exist_ok=True)

    importlib.invalidate_caches()
    loaded = []
    for entry in os.listdir(tools_dir):
        if not entry.endswith(".py") or entry == "__init__.py":
            continue
        tool_name = os.path.splitext(entry)[0]
        if not is_tool_enabled(tool_name):
            print(f"[TOOLS] Disabled: {entry}")
            continue
        file_path = os.path.join(tools_dir, entry)
        mod_stub = f"_dynamic_tool__{os.path.splitext(entry)[0]}"
        spec = importlib.util.spec_from_file_location(mod_stub, file_path)
        if not spec or not spec.loader:
            print(f"[TOOLS] Skip (no spec): {file_path}")
            continue
        module = importlib.util.module_from_spec(spec)
        try:
            spec.loader.exec_module(module)  # runs decorators -> registers tools
            sys.modules[mod_stub] = module
            loaded.append(mod_stub)
            print(f"[TOOLS] Loaded: {file_path}")
        except Exception as e:
            print(f"[TOOLS] Error loading {file_path}: {e}")
    return loaded
