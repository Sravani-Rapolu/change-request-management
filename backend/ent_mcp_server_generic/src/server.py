import asyncio
import logging
import os
import sys
import oracledb
from starlette.responses import JSONResponse, HTMLResponse

from src.mcp_instance import mcp
from starlette.requests import Request
from src.tool_loader import load_all_tools
from src.utils.common_utils import setup_logging
from src.utils.log_context import bind_context

setup_logging()  # Configure logging at the start of the application

# Thin mode cannot authenticate users with unsupported password verifiers (DPY-3015).
# Opt-in via ORACLE_CLIENT_LIB_DIR (set in the Docker image) so local runs and tests stay in Thin mode.
_oracle_client_lib_dir = os.getenv("ORACLE_CLIENT_LIB_DIR")
if _oracle_client_lib_dir and oracledb.is_thin_mode():
    try:
        oracledb.init_oracle_client(lib_dir=_oracle_client_lib_dir)
        logging.getLogger(__name__).info(
            "python-oracledb thick mode enabled | client_version=%s", oracledb.clientversion()
        )
    except Exception as exc:
        logging.getLogger(__name__).error("Unable to enable python-oracledb thick mode | error=%s", exc)

# Get a logger for this module after setup
logger = logging.getLogger(__name__)


load_all_tools()# Import the new tool 


async def _get_tools_dict() -> dict:
    """Return {name: FunctionTool} for all tools registered on ``mcp``."""
    tools = await mcp.list_tools()
    return {t.name: t for t in tools}


def _build_docs_html(tools: dict) -> str:
    """Build the HTML documentation page listing all registered MCP tools."""
    import json as _json

    rows = ""
    for name, tool in tools.items():
        desc = tool.description or "<em>No description</em>"
        # Extract input schema from the tool
        try:
            schema = tool.parameters.get("properties", {}) if isinstance(tool.parameters, dict) else {}
        except Exception:
            schema = {}

        params_html = ""
        if schema:
            for param_name, param_info in schema.items():
                p_type = param_info.get("type", "any")
                p_type = str(p_type)
                p_type = p_type.split("—")[0]
                p_desc = param_info.get("description", "—")
                p_default = param_info.get("default", "")
                default_str = f" (default: <code>{_json.dumps(p_default)}</code>)" if "default" in param_info else ""
                params_html += (
                    f"<li><code>{param_name}</code> : <em>{p_type}</em>"
                    # f"{default_str} — {p_desc}</li>"
                )
        else:
            params_html = "<li><em>No parameters</em></li>"

        rows += f"""
        <div class="tool-card">
            <h3>🔧 {name}</h3>
            <pre>{desc}</pre>
            <h4>Parameters</h4>
            <ul>{params_html}</ul>
        </div>
        """

    html = f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>{mcp.name} — MCP Server Docs</title>
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                   max-width: 1500px; margin: 40px auto; padding: 0 20px; background: #f5f7fa; color: #333; }}
            h1 {{ color: #1a73e8; }}
            h2 {{ border-bottom: 2px solid #1a73e8; padding-bottom: 6px; }}
            .tool-card {{ background: #fff; border: 1px solid #dde; border-radius: 8px;
                         padding: 16px 20px; margin-bottom: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }}
            .tool-card h3 {{ margin-top: 0; color: #1a73e8; }}
            .tool-card h4 {{ margin-bottom: 4px; }}
            .tool-card ul {{ margin-top: 4px; }}
            code {{ background: #eef; padding: 2px 5px; border-radius: 3px; font-size: 0.95em; }}
            .badge {{ display: inline-block; background: #1a73e8; color: #fff; padding: 2px 10px;
                      border-radius: 12px; font-size: 0.85em; margin-left: 8px; }}
            .endpoints {{ margin-bottom: 24px; }}
            .endpoints li {{ margin: 4px 0; }}
        </style>
    </head>
    <body>
        <h1>{mcp.name}</h1>
        <p>MCP endpoint: <code>/mcp</code></p>

        <div class="endpoints">
            <h2>Server Endpoints</h2>
            <ul>
                <li><code>GET /</code> — This documentation page</li>
                <li><code>GET /ent-mcp-docs</code> — Tool documentation (JSON)</li>
                <li><code>POST /mcp</code> — MCP protocol endpoint (SSE / Streamable HTTP)</li>
                <li><code>POST /reload_tools</code> — Reload all tools from disk</li>
                <li><code>GET /health</code> — Health check</li>
            </ul>
        </div>

        <h2>Registered Tools <span class="badge">{len(tools)}</span></h2>
        {rows if rows else "<p>No tools registered yet.</p>"}
    </body>
    </html>
    """
    return html


@mcp.custom_route(path="/", methods=["GET"])
async def index_endpoint(_request: Request):
    """Serve a simple tabular overview of registered MCP tools."""
    import html as _html

    tools = await _get_tools_dict()

    rows = ""
    for idx, (name, tool) in enumerate(tools.items(), start=1):
        # Extract parameter names from schema
        try:
            schema = tool.parameters.get("properties", {}) if isinstance(tool.parameters, dict) else {}
        except Exception:
            schema = {}
        param_count = len(schema)
        param_names = ", ".join(f"<code>{_html.escape(p)}</code>" for p in schema) if schema else "<em>none</em>"
        rows += (
            f"<tr><td>{idx}</td><td><strong>{_html.escape(name)}</strong></td>"
            f"<td>{param_count}</td><td>{param_names}</td></tr>\n"
        )

    html = f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>{mcp.name} — Tools</title>
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                   max-width: 1100px; margin: 40px auto; padding: 0 20px; background: #f5f7fa; color: #333; }}
            h1 {{ color: #1a73e8; }}
            table {{ width: 100%; border-collapse: collapse; background: #fff;
                     box-shadow: 0 1px 3px rgba(0,0,0,0.1); border-radius: 8px; overflow: hidden; }}
            th {{ background: #1a73e8; color: #fff; text-align: left; padding: 12px 16px; }}
            td {{ padding: 10px 16px; border-bottom: 1px solid #eee; vertical-align: top; }}
            tr:last-child td {{ border-bottom: none; }}
            tr:hover td {{ background: #f0f4ff; }}
            code {{ background: #eef; padding: 2px 5px; border-radius: 3px; font-size: 0.9em; }}
            p {{ color: #555; }}
            a {{ color: #1a73e8; }}
        </style>
    </head>
    <body>
        <h1>{mcp.name}</h1>
        <p>{len(tools)} tool(s) registered &mdash; <a href="/ent-mcp-docs">Full documentation</a></p>
        <table>
            <thead>
                <tr><th>#</th><th>Tool Name</th><th>Params</th><th>Parameter Names</th></tr>
            </thead>
            <tbody>
                {rows if rows else "<tr><td colspan='4'>No tools registered yet.</td></tr>"}
            </tbody>
        </table>
    </body>
    </html>
    """
    return HTMLResponse(content=html)

@mcp.custom_route(path="/ent-mcp-docs", methods=["GET"])
async def root_endpoint(_request: Request):
    """Serve an HTML documentation page listing all registered MCP tools."""
    tools = await _get_tools_dict()
    return HTMLResponse(content=_build_docs_html(tools))

# Helper function to dynamically register a tool
@mcp.custom_route(path="/add_new_tool", methods=["POST"])  # type: ignore[attr-defined]
async def add_new_tool(request: Request):
    """
    Adds a new tool with the MCP server.
    Expects JSON payload with: key, name, description, parameters, code (Python source).
    Saves the tool code in the 'tools' folder and loads it.
    """
    data = await request.json()
    required_fields = {"key", "code"}
    missing = required_fields - data.keys()
    if missing:
        return JSONResponse(status_code=400, content={"error": f"Missing fields: {', '.join(missing)}"})

    tool_key = data["key"]
    tool_code = data["code"]
    # Resolve to the tools folder next to this server.py file
    tools_dir = os.path.join(os.path.dirname(__file__), "tools")
    os.makedirs(tools_dir, exist_ok=True)
    tool_path = os.path.join(tools_dir, f"{tool_key}_tool.py")
    # Save the tool code to the tools folder
    try:
        with open(tool_path, "w", encoding="utf-8") as f:
            f.write(tool_code)
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": f"Failed to save tool: {e}"})

    return JSONResponse(content={"message": f"Tool '{tool_key}' is available."})

@mcp.custom_route(path="/reload_tools", methods=["POST"])
async def reload_tools(_request):
    loaded = load_all_tools()
    return JSONResponse(content={"loaded_modules": loaded})

# Health check endpoint
@mcp.custom_route(path="/health", methods=["GET"])
async def health_check(_request):
    # CORS for browsers is configured on Azure Container Apps ingress (portal CORS section), not in code.
    return JSONResponse(content={"status": "ok"})

# Build the ASGI app *after* all custom routes are registered.
# stateless_http=True: no per-session state is pinned to a replica, so any replica
# behind the Container Apps load balancer can serve any request. Stateful mode caused
# "McpError: Session terminated" when a session's follow-up request (e.g. list_tools)
# was routed to a different replica than the one that handled initialize.
fastmcp_http_app = mcp.http_app(stateless_http=True)


class RequestContextMiddleware:
    """Pure-ASGI middleware: capture per-request identity headers and store them
    in contextvars defined in ``src.utils.log_context``.

    Reads these headers from every incoming HTTP request:
      - X-User-Id    -> user_id
      - X-Thread-Id  -> thread_id
      - X-Message-Id -> message_id

    Pure-ASGI form is used (rather than ``BaseHTTPMiddleware``) so it does
    not interfere with FastMCP's streaming/SSE responses on ``/mcp``.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        user_id = thread_id = message_id = None
        if scope["type"] == "http":
            try:
                headers = {
                    k.decode("latin-1").lower(): v.decode("latin-1")
                    for k, v in scope.get("headers", [])
                }
                user_id = headers.get("x-user-id")
                thread_id = headers.get("x-thread-id")
                message_id = headers.get("x-message-id")
            except Exception as e:
                logger.exception("RequestContextMiddleware header parse failed: %s", e)

        # Bind identity for this request and always reset on exit (finally),
        # so values never leak into the next request sharing this task.
        with bind_context(user_id=user_id, thread_id=thread_id, message_id=message_id):
            # Do NOT swallow downstream exceptions — let Starlette/uvicorn handle them so error responses are returned correctly.
            await self.app(scope, receive, send)


fastmcp_http_app.add_middleware(RequestContextMiddleware)

# Run the MCP server
if __name__ == "__main__":
    if sys.platform.startswith("win"):
        try:
            asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
        except Exception:
            pass

    print("Starting MCP server...")
    try:
        import uvicorn

        port = int(os.environ.get("PORT", "8000"))
        uvicorn.run(fastmcp_http_app, host="0.0.0.0", port=port)
    except KeyboardInterrupt:
        print("MCP server stopped by user (KeyboardInterrupt).")
    except Exception as e:
        print(f"MCP server terminated with error: {e}")
    finally:
        print("MCP server shutdown complete.")
