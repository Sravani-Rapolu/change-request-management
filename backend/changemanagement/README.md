# Change Request Backend

This folder contains the complete Change Request backend.

It can run inside this workspace or be separated into its own repository; the active API retrieves historical MOP context from Databricks Vector Search.

## What This README Covers

This README is for the backend only.

- API runtime
- folder structure
- environment setup
- local run commands
- API configuration and tests

Frontend-specific usage is documented in the workspace root README.

## Runtime Architecture

The current backend has two layers:

1. `src/api.py`
- Thin wrapper entrypoint
- Loads the selected Change Management environment config
- Sets default feedback log paths
- Imports the legacy engine dynamically

2. `legacy_engine/mop_api.py`
- Actual FastAPI application
- Handles generate, feedback, confidence, retrieval, and response formatting

## Active Runtime Flow

1. Frontend sends requests to `/api/*`
2. Vite proxies those requests to `http://localhost:8001`
3. `change-request-backend/run_server.py` starts the wrapper app
4. `src/api.py` loads `.env`, binds artifact paths, and exposes the legacy FastAPI app
5. `legacy_engine/mop_api.py` retrieves Remedy and IPCentre context from their separate Databricks Vector Search indexes and generates MOPs using the existing Databricks serving endpoint.

### Remedy Vector Search

Remedy preprocessing, chunking, and embedding are managed in Databricks. The API
does not load a Remedy CSV, pickle cache, FAISS index, or SentenceTransformer.

| Setting | Default |
|---|---|
| `CHANGE_MANAGEMENT_DATABRICKS_HOST` | Host from the selected environment config |
| Remedy Vector Search endpoint/index | Environment profile values; dev/nonprod use `chg_worklog_vs_endpoint` and `dev_landing_dlh_eo.daie.chg_worklog_index`; prod must be configured |
| `CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_ENDPOINT` / `..._INDEX` | Optional Change Management-specific overrides |
| `MOP_VECTOR_SEARCH_ENDPOINT` / `MOP_VECTOR_SEARCH_INDEX` | Backward-compatible legacy overrides |
| IPCentre Vector Search endpoint/index | `ipcentre_mop_vs_endpoint` / `dev_landing_dlh_eo.daie.ipcentre_mop_index` in development and nonprod; not configured in prod |
| `CHANGE_MANAGEMENT_DATABRICKS_TOKEN_SECRET_NAME` | Secret name from the selected environment config |

The Remedy DELTA_SYNC index uses managed `databricks-gte-large-en` embeddings. Requests
send `query_text`, never a locally generated query vector, and retrieve six
matches by default (the existing `top_k` request field still overrides this).
IPCentre uses its separate DELTA_SYNC index, `dev_landing_dlh_eo.daie.ipcentre_mop_index`,
with managed `databricks-qwen3-embedding-0-6b` embeddings. IPCentre queries use
`query_text` and `query_type="ANN"`; results are adapted from indexed chunks into
the existing generation sections. The index is filtered to `customer=Allegion`
and `source_type=sharepoint_mop`. Both retrieval paths use the Change Management
Key Vault token. The production IPCentre endpoint and index remain unset until
the production resources are created; configure them with
`CHANGE_MANAGEMENT_IPCENTRE_VECTOR_SEARCH_ENDPOINT` and
`CHANGE_MANAGEMENT_IPCENTRE_VECTOR_SEARCH_INDEX` when available.
API authentication obtains the PAT exclusively from Azure Key Vault and caches
it in memory. Direct token environment variables are ignored by the API runtime. If Key Vault
cannot provide a token, authentication fails rather than using another source.
This applies to Remedy and IPCentre search and LLM generation.
There is no fallback to Network Planning or Incident secrets. Generic shared
Databricks, vault, identity, and model environment variables do not override
Change Management settings.
Restart the backend after changing this configuration or rotating the PAT.

Search results preserve `change_id`, `section`, `change_type`, `tool`,
`environment`, and score for the existing response model. Internal callers can
pass a JSON filter string to `retrieve(..., filters_json=...)`; the SDK receives
the parsed filter dictionary. Public request and response fields are unchanged.
`/health` retains `chunks_loaded`, now populated from the index's
`status.indexed_row_count` (zero if the service omits that count).

Install from the workspace root with
`pip install -r changemanagement/requirements.txt`. The API does not require
local CSV corpora, FAISS indexes, embedding caches, or SentenceTransformer models.

## Active Files

- `run_server.py`: starts the API on port `8001`
- `src/api.py`: wrapper entrypoint
- `src/config.py` and `src/config_*.py`: environment-specific Databricks and Key Vault settings
- `legacy_engine/mop_api.py`: API routes, Remedy and IPCentre retrieval, generation, and scoring
- `ipcentre_rag/config.py`, `llm_generator.py`, and `docx_writer.py`: IPCentre runtime configuration and output

## Setup

From the workspace root or from this folder:

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r change-request-backend/requirements.txt
```

The API retrieves Remedy and IPCentre context from Databricks Vector Search; no
local retrieval data or embedding artifacts need to be generated.

## Environment Configuration

Create a real `.env` file in this folder using `.env.example`.

Set the environment; the matching config supplies the workspace, vault, managed
identity client ID, and secret name for both Remedy and IPCentre:

```env
APP_ENV=nonprod
```

| `APP_ENV` | Config | Databricks token secret |
|---|---|---|
| `development` (default), `nonprod` | `config_development.py`, `config_nonprod.py` | `CHANGE-DATABRICKS-TOKEN` |
| `prod`, `production` | `config_prod.py` | `CHANGE-MANAGEMENT-DATABRICKS-TOKEN` |

If necessary, override Change Management only using
`CHANGE_MANAGEMENT_DATABRICKS_HOST`,
`CHANGE_MANAGEMENT_DATABRICKS_TOKEN_SECRET_NAME`,
`CHANGE_MANAGEMENT_AZURE_KEY_VAULT_URL`,
`CHANGE_MANAGEMENT_AZURE_MANAGED_IDENTITY_CLIENT_ID`, or
`CHANGE_MANAGEMENT_LLM_MODEL`. Standalone generation scripts additionally accept
`CHANGE_MANAGEMENT_DATABRICKS_TOKEN`, `CHANGE_MANAGEMENT_DATABRICKS_ENDPOINT_URL`,
and `CHANGE_MANAGEMENT_DATABRICKS_BASE_URL`; API authentication still reads the
selected Key Vault secret. Do not put PAT values in source or committed env files.

The managed identity must be attached to the application and have secret-read
access to the selected vault. Its Databricks token must be valid in the matching
workspace. Set the Remedy endpoint and index in the selected environment profile.
Existing deployments can continue to override them with `MOP_VECTOR_SEARCH_ENDPOINT`
and `MOP_VECTOR_SEARCH_INDEX`; new overrides should use
`CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_ENDPOINT` and
`CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_INDEX`.

`src/api.py` loads this backend-root `.env` before importing the legacy runtime.

## Run the Backend

### Recommended

From workspace root:

```bash
python change-request-backend/run_server.py
```

Or direct:

```bash
python -m uvicorn src.api:app --host 0.0.0.0 --port 8001
```

This starts the current backend on `http://localhost:8001`.

### Legacy engine directly

```bash
python change-request-backend/legacy_engine/run_server.py
```

This starts the legacy app on `http://localhost:8000`.

## Runtime Notes

- The frontend sends `Generate MOP` to `/change-management/generate-mop`.
- Generation and feedback JSON requests accept optional `to`, `cc`, and `bcc` fields as arrays or comma/semicolon/newline-separated strings. The Remedy generation multipart/form endpoint accepts the same names, with JSON-encoded arrays or separated strings. Each group is normalized independently; recipients are never moved between roles.
- Explicit recipient groups are authoritative in generation and revisions, including IPCentre generation and DOCX output. Empty groups stay empty rather than being populated from `poc` or historical examples. If all three groups are omitted or null, legacy `poc` generation behavior is preserved.
- Feedback submit records and acceptance/rejection logs preserve normalized `to`, `cc`, and `bcc` arrays alongside the separate legacy `poc` field in both channel JSON stores and JSONL logs.
- For Firewall changes, Change Summary alone can supply the rule details. Change Body and the Excel Change Form (`.xlsx`/`.xls`) are optional supplements. Change Summary and Point of Contact(s) remain required in the UI.
- Vite proxies `/change-management` and `/health` to `http://localhost:8001`.
- Remedy and IPCentre retrieval use separate managed Databricks Vector Search indexes.

## Operational Notes

- If you modify `legacy_engine/mop_api.py`, restart the backend.
- `logs/` is where feedback logs are expected to be written.
- `outputs/` may contain retained generated MOP artifacts.

## Separation Readiness

This backend is already structured so it can be moved out of the frontend repo if needed.

If you separate it later, the only frontend-side changes should be:

- update Vite proxy targets if host/port changes
- update npm scripts if path changes
