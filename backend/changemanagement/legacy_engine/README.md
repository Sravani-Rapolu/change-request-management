# MOP Generator — Backend API

FastAPI backend for the **Operations Automation Portal**.  
Implements a full RAG pipeline (Databricks Vector Search retrieval for Remedy and IPCentre, Databricks LLM generation, and structure scoring) and exposes REST endpoints consumed by the React UI.

---

## Prerequisites

| Requirement | Version |
|---|---|
| Python | 3.10 or later |
| pip | latest |
| Databricks workspace access | PAT token required |
| Network access | Must reach `adb-*.azuredatabricks.net` |

---

## Folder Structure

```
change-request-backend/legacy_engine/
├── mop_api.py                  # Main FastAPI application
├── run_server.py               # Launcher (sets working directory correctly)
├── requirements.txt            # Python dependencies
├── .env                        # Credentials (not committed to git)
├── .env.example                # Credentials template
└── __init__.py                 # Package marker
```

---

## Setup

### 1. Create and activate a virtual environment

```powershell
# From the project root (Im_ai_recommendation_ui/)
python -m venv .venv

# Windows PowerShell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
.\.venv\Scripts\Activate.ps1
```

### 2. Install dependencies

```powershell
pip install -r change-request-backend/legacy_engine/requirements.txt
```

Dependencies installed:

| Package | Version |
|---|---|
| fastapi | 0.115.0 |
| uvicorn | 0.30.1 |
| databricks-sdk | 0.32.0 |
| pandas | ≥ 2.0.0 |
| pydantic | ≥ 2.0.0 |
| python-dotenv | ≥ 1.0.1 |

### 3. Configure credentials

Create a `.env` file in the `change-request-backend/legacy_engine/` folder:

```env
DATABRICKS_HOST=https://<your-workspace>.azuredatabricks.net
AZURE_KEY_VAULT_URL=https://<vault-name>.vault.azure.net/
DATABRICKS_TOKEN_SECRET_NAME=CHANGE-DATABRICKS-TOKEN
```

A template is provided in `.env.example`.

Store the Databricks PAT in Azure Key Vault. The API ignores `DATABRICKS_TOKEN`
and uses only the configured Key Vault secrets. Grant the application identity
secret-read access; for local development, use an authenticated Azure CLI or
Azure Developer CLI session. Restart the API after token rotation.

### 4. Configure Remedy Vector Search

Install `changemanagement/requirements.txt`, including `databricks-vectorsearch>=0.40`.
Remedy reads its endpoint and index from the selected Change Management
environment profile. Development/nonprod use `chg_worklog_vs_endpoint` and
`dev_landing_dlh_eo.daie.chg_worklog_index`; prod must be configured with its
own resource names. Preferred overrides are
`CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_ENDPOINT` and
`CHANGE_MANAGEMENT_REMEDY_VECTOR_SEARCH_INDEX`. Existing
`MOP_VECTOR_SEARCH_ENDPOINT` and `MOP_VECTOR_SEARCH_INDEX` overrides remain supported.
The existing Key Vault token helper provides the PAT. Query embeddings are
managed by the index (`databricks-gte-large-en`); no local Remedy data or
embedding artifacts are required. IPCentre uses its managed-embedding Databricks
index `dev_landing_dlh_eo.daie.ipcentre_mop_index` on the `ipcentre_mop_vs_endpoint`
endpoint in development/nonprod. Queries use `query_text` with ANN search and
filter for Allegion SharePoint MOP chunks. The production IPCentre index is not
configured yet; set `CHANGE_MANAGEMENT_IPCENTRE_VECTOR_SEARCH_ENDPOINT` and
`CHANGE_MANAGEMENT_IPCENTRE_VECTOR_SEARCH_INDEX` after production resources exist.
Local CSV, FAISS, and SentenceTransformer retrieval artifacts are not used by the API.

---

## Running the Backend

### Option A — Recommended (using run_server.py)

```powershell
cd change-request-backend/legacy_engine
python run_server.py
```

`run_server.py` automatically sets the working directory so relative data paths resolve correctly regardless of where you launch from.

### Option B — Direct uvicorn with --app-dir

```powershell
python -m uvicorn mop_api:app --host 0.0.0.0 --port 8000 --app-dir "C:\path\to\change-request-backend\legacy_engine"
```

### Option C — From the backend directory

```powershell
cd change-request-backend/legacy_engine
python -m uvicorn mop_api:app --host 0.0.0.0 --port 8000
```

> **Note:** Remedy and IPCentre connect to their separate managed search indexes lazily on the first request. IPCentre's local FAISS pipeline is not used by the API.

---

## Verifying the Backend is Running

```powershell
Invoke-WebRequest http://127.0.0.1:8000/health -UseBasicParsing | ConvertFrom-Json
```

Expected response:

```json
{
  "status": "ok",
  "chunks_loaded": 27056,
  "model": "databricks-claude-sonnet-4-5",
  "databricks_configured": true
}
```

---

## API Endpoints

### `GET /health`

Returns server health and configuration status.

**Response:**
```json
{
  "status": "ok",
  "chunks_loaded": 27056,
  "model": "databricks-claude-sonnet-4-5",
  "databricks_configured": true
}
```

---

### `POST /change-management/generate-mop`

Generates a full MOP document for a given change request using RAG + LLM.

**Request body:**

```json
{
  "summary": "Brief description of the change",
  "description": "Full change request body with technical details",
  "poc": "implementer@lumen.com",
  "change_type": "DNS",
  "template": "(Optional) Paste your MOP template here. Leave blank to use default."
}
```

| Field | Required | Description |
|---|---|---|
| `summary` | Yes | Short change title |
| `description` | Yes | Full change body text |
| `poc` | No | Point of contact |
| `change_type` | No | DNS / Firewall / Server Upgrade / General |
| `template` | No | Custom MOP template. If provided, output follows that structure exactly. |

**Response:**

```json
{
  "mop": "Section 1 MOP content...",
  "implementer_notes": "Section 2 implementer notes...",
  "confidence": {
    "score": 82.5,
    "label": "High",
    "top_score": 0.89,
    "avg_score": 0.76,
    "section_diversity": 5
  },
  "structure": {
    "score": 88.89,
    "sections_found": 8,
    "sections_expected": 9
  },
  "validation": {
    "score": 0.8,
    "checks": {
      "has_precheck": true,
      "has_steps": true,
      "has_validate": true,
      "has_backout": true,
      "has_communication": false
    }
  }
}
```

---

## Template Behavior

| Template field | Behavior |
|---|---|
| Empty / blank | Uses built-in default MOP structure (7 sections) |
| "General" or "default" | Treated as empty, uses default structure |
| Custom text | Output strictly follows that template's headings and section order |

**When using a custom template:**
- Section 1 contains only template structure filled with data from the change body.
- Section 2 (Implementer Notes) contains all assumptions, risks, and missing information.
- Values not present in the change body are kept as placeholders — not invented.

---

## Stopping the Backend

### Stop by port (Windows PowerShell)

```powershell
Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique |
  ForEach-Object { Stop-Process -Id $_ -Force }
```

### Or press `Ctrl+C` in the terminal running uvicorn.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `Cannot connect to remote server` on health check | Backend not running | Start with `python run_server.py` |
| `Error loading ASGI app. Could not import module "mop_api"` | Wrong working directory | Use `run_server.py` or `--app-dir` flag |
| `401 Unauthorized` from Databricks | Token expired or wrong | Refresh PAT in `.env` and restart |
| `503` on IPCentre generation in prod | Production index is not configured | Configure the production IPCentre endpoint and index after provisioning |
| Slow first request | Databricks index/client initialization | Expected on first access; subsequent requests reuse the client |
| Port already in use `WinError 10048` | Old process on port 8000 | Run the stop-by-port command above |

---

## Running with the Frontend

Both services must be running at the same time.

**Terminal 1 — Backend:**
```powershell
cd change-request-backend/legacy_engine
python run_server.py
```

**Terminal 2 — Frontend:**
```powershell
cd Im_ai_recommendation_ui
npm run dev
```

Frontend dev server: http://localhost:5173  
Backend API: http://localhost:8000  

The Vite proxy in `vite.config.ts` forwards `/api`, `/recommend`, and `/health` calls from the frontend to the backend automatically.

---

## Environment Variables Reference

| Variable | Required | Description |
|---|---|---|
| `DATABRICKS_HOST` | Yes | Full workspace URL e.g. `https://adb-xxxx.azuredatabricks.net` |
| `AZURE_KEY_VAULT_URL` | Yes | Key Vault containing the Databricks PAT |
| `DATABRICKS_TOKEN_SECRET_NAME` | No | PAT secret name; defaults to `CHANGE-DATABRICKS-TOKEN` |
