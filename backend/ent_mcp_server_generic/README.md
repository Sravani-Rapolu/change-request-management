# Green Disconnect MCP Server (`ent_mcp_server_generic`)

This folder contains the generated MCP server that hosts tools used for the **Green Disconnect Order** personal workflow.

The server provides MCP tools that wrap:
- API calls (for example SDP and other service endpoints)
- Database queries (SQLite and Oracle-backed query tools)
- Utility/validation logic used in disconnect-order flows

Tool coverage is aligned with systems tracked in [../source_systems.md](../source_systems.md) (for example Casper, CORE, LIMS, SDP, Fusion, QOEW, ORION, Salesforce, and CNS).

## Folder Structure

```text
ent_mcp_server_generic/
├── Dockerfile                    # Container image for server runtime
├── pytest.ini                    # Pytest configuration
├── requirements.txt              # Python dependencies for container/local runtime
├── requirements-test.txt         # Test-only dependencies
├── src/
│   ├── mcp_instance.py           # FastMCP instance ("ENT DISCO MCP SERVER")
│   ├── server.py                 # Server entry point, ASGI app, custom routes, middleware
│   ├── tool_loader.py            # Dynamic discovery/loading of enabled files in src/tools/
│   ├── config/                   # Environment config + tools.yaml and its loader
│   ├── tools/                    # Tool implementations (API wrappers, DB tools, validators)
│   └── utils/                    # Logging, credentials, validation, request-context helpers
└── tests/                        # Pytest unit tests mirroring the src/ layout
```

## Current Tool Modules

The server auto-loads every enabled `*.py` file from `src/tools/` (except
`__init__.py`). Each filename must match a top-level key in `tools.yaml`
(see the critical rule below). Current tools:

- `casper_get_service_details.py`
- `cns_send_message.py`
- `core_get_circuit_order_status.py`
- `eflow_get_order_details.py`
- `fusion_get_csp_contact.py`
- `get_inid_circuit_details.py`
- `get_xlr_details.py`
- `green_mcp_tool.py`
- `lims_get_service_status.py`
- `opsconsole_get_queue_name.py`
- `opsconsole_get_ticket_details.py`
- `opsconsole_get_ticket_queue.py`
- `sdp_get_order_details.py`
- `sdp_get_ticket_status.py`
- `sdp_submit_sales_order_disconnect.py`
- `swift_get_product_details.py`
- `swift_ticket_validation.py`
- `udl_get_order_summary.py`
- `validate_billing_start_date.py`
- `validate_commit_date.py`

## Caveat: ORION LOA Extraction — Prod vs Test Authentication

`opsconsole_get_ticket_details` fetches the LOA (Letter of Authorization) HTML
from ORION. LOA attachment paths use the short hostnames `orion` (prod) and
`oriontest` (test), which the tool rewrites to their resolvable FQDNs
`orion.corp.intranet` and `oriontest.corp.intranet`.

The two environments are configured with **different authentication**, so they
behave differently for headless (service-to-service) calls:

| Environment | Host | Auth challenge | Headless fetch |
| --- | --- | --- | --- |
| **Prod** | `orion.corp.intranet` | `401` + `WWW-Authenticate: Negotiate` / `NTLM` (Windows Integrated Auth) | ✅ Works — `HttpNtlmAuth` with the service account |
| **Test** | `oriontest.corp.intranet` | `302` → `login.microsoftonline.com` (interactive Entra ID / OIDC) | ❌ Fails — no NTLM offered; redirects to interactive sign-in |

Implications:

- Against **test**, LOA extraction returns a `302` redirect error (bounced to
  Microsoft login) and `loa_html` is `None`. This is expected — the test site is
  behind interactive SSO and cannot be consumed by a backend service as-is.
- To make **test** usable headlessly, the `oriontest` app owner must enable
  Windows Integrated Auth (Negotiate/NTLM) to match prod, or expose the LOA
  endpoint as an Entra-protected API with a service principal (client
  credentials). No client-side change fixes this.
- Both FQDNs resolve to **private `10.120.226.x`** addresses. When running in
  Azure Container Apps, the environment needs VNet integration plus
  ExpressRoute/VPN and DNS forwarding for `corp.intranet` to reach these hosts.

## Runtime Behavior

- `src/server.py` calls `load_all_tools()` at startup; disabled tools (per
  `tools.yaml`) are skipped.
- Each tool module registers MCP tool handlers using decorators during import.
- The ASGI app is built with `mcp.http_app(stateless_http=True)` so any replica
  behind the load balancer can serve any request (avoids "Session terminated"
  errors under horizontal scaling).
- `RequestContextMiddleware` binds per-request identity headers (see
  *Logging & Request Tracing*).
- Server runs under `uvicorn`, bound to `0.0.0.0` on the port from the `PORT`
  env var (default `8000`).

## HTTP Routes Exposed by the Server

- `GET /`
  - HTML overview table of all registered tools and their parameters.
- `GET /ent-mcp-docs`
  - HTML documentation page describing each registered tool.
- `POST /mcp`
  - MCP protocol endpoint (SSE / Streamable HTTP).
- `GET /health`
  - Returns `{ "status": "ok" }`.
- `POST /reload_tools`
  - Re-imports enabled tool modules from `src/tools/` and returns the loaded
    module list.
- `POST /add_new_tool`
  - Accepts a JSON payload with:
    - `key`: tool file key
    - `code`: Python source to save as `src/tools/<key>_tool.py`
  - Saves the file so it can be reloaded.

> Note: After `POST /add_new_tool`, call `POST /reload_tools` to import/register the newly added tool in the current process.

## Local Development

### Prerequisites
- Python 3.11+
- Network access/credentials for required enterprise systems (where applicable)

### Setup

From the repository root:

```bash
cd ent_mcp_server_generic
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS/Linux
source .venv/bin/activate
pip install -r requirements.txt
```

### Run

Run from the package root (`ent_mcp_server_generic/`) as a module so the
`from src....` absolute imports resolve:

```bash
python -m src.server
```

The port can be overridden with the `PORT` environment variable (default `8000`).

### Basic Health Check

```bash
curl http://127.0.0.1:8000/health
```

Or open `http://127.0.0.1:8000/` for the tools overview and
`http://127.0.0.1:8000/ent-mcp-docs` for full tool documentation.

## Docker

From `ent_mcp_server_generic/`:

```bash
docker build -t green-disconnect-mcp-server .
docker run --rm -p 8000:8000 green-disconnect-mcp-server
```

## Testing

Unit tests live under `tests/` and mirror the `src/` layout. Configuration is in
[pytest.ini](pytest.ini) (project root on `pythonpath`, `--import-mode=importlib`,
`asyncio_mode=auto`).

```bash
pip install -r requirements-test.txt
# From the package root (ent_mcp_server_generic/)
pytest
```

## Configuration Notes

- Keep DB credentials out of source files; use environment variables/secrets injection for real environments.
- Update Oracle/service access values according to the target environment listed in [../source_systems.md](../source_systems.md).

## Tool Configuration (`tools.yaml`)

All externalized tool values — hostnames, URLs, service names, ports, SQL
queries, API endpoints, Key Vault secret names, timeouts — live in
[src/config/tools.yaml](src/config/tools.yaml). Tool code never hardcodes these
values; it reads them from the config at runtime.

### How It Is Loaded

Loading is centralized in
[src/config/tool_config_loader.py](src/config/tool_config_loader.py):

```python
from src.config.tool_config_loader import get_tool_config

cfg = get_tool_config("casper_get_service_details")
host  = cfg["database"]["host"]           # already env-resolved
query = cfg["validation_query"]
```

Key behaviors:

- **Parsed once, cached.** `tools.yaml` is read and parsed a single time per
  process (`@lru_cache`). Use `reload_tools_yaml()` to force a re-read (tests /
  hot-reload).
- **Environment-aware.** The active environment is resolved from `APP_ENV` (via
  `ENV` in [src/config/config.py](src/config/config.py)) into one of
  `development`, `nonprod`, or `prod`.
- **Deep merge.** For a tool that defines an `environments` block, the
  `environments.<active_env>` section is deep-merged **over** the tool's base
  config, and the `environments` key is stripped out. Callers always receive a
  single, fully-resolved dictionary — they do not know or care which environment
  is active.
- **Missing env section.** If a tool has an `environments` block but no entry for
  the active environment, the loader logs a warning and returns the base config
  unchanged.

### Structure of a Tool Block

Each top-level key is a tool name. Values fall into two groups:

- **Static (base) fields** — identical across all environments (e.g.
  `user_secret_name`, `timeout`, `port`, SQL queries). Keep these at the top
  level of the tool block.
- **Variable (environment-specific) fields** — differ per environment (e.g.
  `host`, `token_url`, `service_name`). Place these under
  `environments.<env>`.

```yaml
casper_get_service_details:
  database:
    port: 1521                                    # static — same everywhere
    user_secret_name: "DLHEO-...-USERNAME"        # static
    password_secret_name: "DLHEO-...-PWD"         # static
  environments:
    development:
      database:
        host: "RACORAD22-SCAN.TEST.INTRANET"      # variable — per env
        service_name: "SVC_oprod01t"
    nonprod:
      database:
        host: "..."
        service_name: "..."
    prod:
      database:
        host: "REPLACE_WITH_PROD_DB_HOST"
        service_name: "REPLACE_WITH_PROD_SERVICE"
```

### Moving a Field From Static to Variable

Do this when a value that was the same everywhere now needs to differ per
environment (for example, a URL that is different in prod).

1. **Remove** the field from the tool's base block.
2. **Add** it under `environments.<env>.<same nested path>` for **every**
   environment (`development`, `nonprod`, `prod`), giving each its own value.
   The nested path (e.g. `api:` → `order_summary_url:`) must match the base
   structure so the deep merge lands it in the right place.
3. **No tool code changes are required** — `get_tool_config(...)` still returns
   the value at the same key path after merging.

Example — promoting `order_summary_url` from static to environment-specific:

```yaml
# BEFORE — static (same URL for all environments)
udl_get_order_summary:
  api:
    user_secret_name: "OPSCONSOLE-CONSUMER-KEY"
    password_secret_name: "OPSCONSOLE-CONSUMER-SECRET"
    timeout: 30
    order_summary_url: "https://api-test1.test.intranet/Enterprise/v1/DataServices/orderSummary"
```

```yaml
# AFTER — variable (per-environment URL)
udl_get_order_summary:
  api:
    user_secret_name: "OPSCONSOLE-CONSUMER-KEY"
    password_secret_name: "OPSCONSOLE-CONSUMER-SECRET"
    timeout: 30
  environments:
    development:
      api:
        order_summary_url: "https://api-test1.test.intranet/Enterprise/v1/DataServices/orderSummary"
    nonprod:
      api:
        order_summary_url: "https://api-nonprod.../Enterprise/v1/DataServices/orderSummary"
    prod:
      api:
        order_summary_url: "https://api-prod.../Enterprise/v1/DataServices/orderSummary"
```

Tool code stays unchanged:

```python
cfg = get_tool_config("udl_get_order_summary")
url = cfg["api"]["order_summary_url"]   # resolves to the active env's value
```

To go the other way (variable → static), remove the field from every
`environments.<env>` block and add it once to the base block.

## Adding or Updating Tools

> **⚠️ CRITICAL RULE — the tool filename MUST equal its `tools.yaml` key.**
> `tool_loader.py` derives the tool name from the filename (`<name>.py` → `<name>`)
> and looks that exact string up in `tools.yaml`. If the filename and key do not
> match, the loader finds no entry and **silently skips the file** (the tool never
> registers). Example: `src/tools/casper_get_service_details.py` **requires** the
> key `casper_get_service_details:` in `src/config/tools.yaml`.

**Convention: one file → one `tools.yaml` entry.**

- Every file in `src/tools/` must have a matching top-level key in `tools.yaml`
  whose name equals the filename without `.py` (e.g. `casper_get_service_details.py`
  → `casper_get_service_details:`).
- Each `tools.yaml` entry must include an `enabled` flag under every
  `environments.<env>` block (`development`, `nonprod`, `prod`). Tools without a
  YAML entry are blocked at startup with a warning.
- The enabled/disabled check is **file-level**: all `@mcp.tool()` functions in a
  file are loaded or skipped together. If per-function enable/disable control is
  needed, split into separate files.

Steps to add a new tool:

1. Add a Python file in `src/tools/`.
2. Add a corresponding entry in `src/config/tools.yaml` with `enabled: true/false`
   under each environment block and any required config values.
3. Restart the server **or** call `POST /reload_tools`.

## Logging & Request Tracing

The server uses standard Python `logging` with a per-request context layer, plus
Azure Monitor OpenTelemetry for distributed tracing.

### Architecture

| Component | Location | Responsibility |
|---|---|---|
| `setup_logging()` | `src/utils/common_utils.py` | Configures root logger, attaches console handler, registers `MCPServerLogFilter`, wires Azure Monitor OpenTelemetry, instruments `requests`. |
| `MCPServerLogFilter` | `src/utils/common_utils.py` | On every log record: prepends `[MCP SERVER]` to the message and attaches `user_id`, `thread_id`, `message_id` from contextvars. |
| `log_context.py` | `src/utils/log_context.py` | Defines three `ContextVar`s (`user_id`, `thread_id`, `message_id`), the `bind_context(...)` context manager that sets them and resets them on exit, plus `get_*` accessors. |
| `RequestContextMiddleware` | `src/server.py` | Pure-ASGI middleware that reads `X-User-Id`, `X-Thread-Id`, `X-Message-Id` from every incoming request and binds them for the duration of that request via `bind_context(...)`. |

### Request-Scoped Identity Headers

Every incoming HTTP request to the MCP server is inspected for these headers
(case-insensitive). When present, they are bound to the current async task's
context and become available to all downstream tool code:

| Header | ContextVar | Default | Purpose |
|---|---|---|---|
| `X-User-Id` | `user_id` | `"anonymous"` | Authenticated end-user identity |
| `X-Thread-Id` | `thread_id` | `None` (rendered as `N/A`) | Conversation/session id; persists across messages |
| `X-Message-Id` | `message_id` | `None` (rendered as `N/A`) | Unique id for a single message within a thread |

Because Python `contextvars` are per-task, requests handled concurrently do not
leak context into each other. In addition, `bind_context(...)` always
establishes a clean per-request baseline and resets each contextvar on exit
(using the `Token` returned by `ContextVar.set`, in a `finally` block), so a
request that omits a header cannot inherit a previous request's identity.

### Log Format

Console output uses:

```text
YYYY-MM-DD HH:MM:SS,mmm - <logger_name> - <LEVEL> - [MCP SERVER] <message>
```

The `user_id`, `thread_id`, and `message_id` attributes are attached to each
`LogRecord` (not the formatted text) so OpenTelemetry exporters and Azure
Monitor capture them as structured fields.

### Using the Logger in Tools

Every tool file just needs a module-level logger — context is auto-attached:

```python
import logging

logger = logging.getLogger(__name__)

@mcp.tool()
async def my_tool(circuit_id: str):
    logger.info("my_tool invoked | circuit_id=%s", circuit_id)
    # user_id / thread_id / message_id are automatically present on the record
```

No manual passing of identity values is required.

### Azure Monitor / Application Insights

`setup_logging()` calls `configure_azure_monitor(...)` using the connection
string stored in Azure Key Vault under the name configured by
`APPINSIGHTS_CONNECTION_STRING_SECRET_NAME` (see `src/config/config*.py`).
Logs and traces flow to App Insights automatically.

`RequestsInstrumentor().instrument()` wraps the `requests` library so outbound
HTTP calls from tools appear as dependency spans in the trace.


### Noisy Library Levels

These are reduced to `WARNING` by `setup_logging()`:

- `azure`
- `azure.core.pipeline.policies.http_logging_policy`

Tune additional loggers from your own startup code if needed:

```python
import logging
logging.getLogger("httpx").setLevel(logging.WARNING)
```

### Troubleshooting Logs

- **All records show `anonymous` / `N/A`** — Caller is not sending the
  `X-User-Id` / `X-Thread-Id` / `X-Message-Id` headers, or middleware is not
  registered (check `src/server.py` for `RequestContextMiddleware`).
- **Missing context inside a background task** — `asyncio.create_task(...)`
  inherits context at creation time; if you spawn work after the request has
  returned, snapshot it with `contextvars.copy_context()` and run inside it.
- **Nothing in App Insights** — Check startup logs for
  *"Could not configure Azure Monitor"* and confirm
  `APPINSIGHTS_CONNECTION_STRING_SECRET_NAME` resolves in Key Vault. Logs will
  still be written to `app_fallback.log`.

## Troubleshooting

- If a tool does not appear, check server logs for `[TOOLS] Error loading ...` from `tool_loader.py`.
- Verify dependency installation (`pip install -r requirements.txt`).
- Confirm network/VPN and DB/API credentials for enterprise systems before running integration tools.
