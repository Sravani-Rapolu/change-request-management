# AI Incident Ticket Workflow Recommender

A Python solution that trains on historical incident tickets from CSV and recommends the best workflow for new tickets. Two independent models are supported side by side: **Remedy** (HPD) and **IPCenter**.

## Features

- CSV ingestion and validation
- Text feature extraction using TF-IDF
- Text normalization (lowercasing, punctuation cleanup, whitespace normalization)
- Rare-label filtering for more stable classifier training
- Multi-class workflow recommendation model using logistic regression
- Top-K quality metrics (Top-1, Top-3, Top-5)
- FastAPI endpoints for runtime recommendations, separate routers for Remedy and IPCenter
- LLM-driven grounded recommendation endpoint using model candidates + similar historical tickets (RAG-lite)
- CLI training script and test scaffold

## Expected CSV Columns

Default training expects these input columns (aligned with your HPD export):

- `Short_Description`
- `Detailed_Description`
- `Description`
- `Service_Type`
- `Work_Log_Type`

And target label column:

- `Assigned_Group`

You can override these via CLI parameters.

## Setup

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
pip install -e .
```

## Key Vault Configuration

For Azure, set `APP_ENV` to `nonprod` or `production`. The application then loads
these required configuration values from Key Vault at startup and fails startup
if one is missing, empty, or invalid:

- `KV-AR-API-BASE-URL`, `KV-AR-API-SERVER`, `KV-AR-API-FORM`, `KV-AR-API-TIMEOUT-SEC`, `KV-AR-API-VERIFY-SSL`
- `KV-USE-DATABRICKS-VECTOR-SEARCH`, `KV-DATABRICKS-VS-ENDPOINT-NAME`, `KV-DATABRICKS-VS-INDEX-NAME`, `KV-DATABRICKS-VS-TEXT-COLUMN`, `KV-DATABRICKS-VS-WORKFLOW-COLUMN`, `KV-DATABRICKS-VS-COLUMNS`
- `KV-IPCENTER-DATABRICKS-VS-INDEX-NAME`

The AR credentials are read from `kv-ar-api-username` and `kv-ar-api-password`
by default. Set `AR_API_USERNAME_SECRET_NAME` or
`AR_API_PASSWORD_SECRET_NAME` in Azure App Settings only if those secret names
differ.

### AR API SSL certificate verification

If the AR API host presents a self-signed or internal-CA certificate, requests fail
with `[SSL: CERTIFICATE_VERIFY_FAILED] ... self-signed certificate in certificate
chain`. Do **not** fix this by setting `KV-AR-API-VERIFY-SSL` to `false` in Key Vault
— that disables certificate verification entirely for every AR API call. Instead:

1. Export the AR API host's CA certificate chain (the self-signed root or internal
   intermediate CA, not the leaf/server certificate) as PEM text.
2. Create a Key Vault secret with that PEM text as the value — name it
   `mcp-ca-cert` (the default nonprod/prod look up) or any name you prefer, and
   set `AR_API_CA_CERT_SECRET_NAME` in Azure App Settings to that name if it differs.
3. Restart the app. `ar_client.py` loads this secret once, builds an `ssl.SSLContext`
   that trusts the system's default CAs *plus* this extra CA, and uses it for every AR
   API request — real certificate validation stays on, only this one extra CA is added
   as trusted.

For local development, set `AR_API_CA_CERT_FILE` in `.env` to the path of a local PEM
file instead of using Key Vault. Leaving both `AR_API_CA_CERT_SECRET_NAME` and
`AR_API_CA_CERT_FILE` unset preserves the previous behavior (plain `AR_API_VERIFY_SSL`
boolean).

Vector Search uses `DATABRICKS_VS_TOKEN_SECRET_NAME` when configured, otherwise
`DATABRICKS_TOKEN_SECRET_NAME`, otherwise the local `DATABRICKS_TOKEN`.
Set one of the secret-name app settings to the name of the Databricks token
secret in Key Vault; it is separate from the listed Vector Search configuration
secrets. Configured secret lookup failures never fall back to plaintext credentials.

Also set `AZURE_KEY_VAULT_URL`, `AZURE_MANAGED_IDENTITY_CLIENT_ID`, and
`DATABRICKS_HOST` in Azure App Settings. Local development uses `.env` when
`APP_ENV` is `development`; `nonprod`, `prod`, and `production` load the listed
settings from Key Vault and do not load that file.

Locally, run `az login` before starting the application. Azure-hosted processes use
managed identity and need vault/network access. Restart the API after changing settings.

## Train Model

### Remedy model (default path: `models/workflow_model.joblib`)

Currently trained from `data/Remedy_Closed_Resolved_current_year_cleaned.csv` (pipe-delimited export covering 2026-01-01 through 2026-01-21; 6,735 incidents, 64 `Assigned_Group` classes after rare-label filtering; top-1/top-3/top-5 accuracy 77.5% / 90.2% / 93.2%):

```bash
python -m src.train --csv data/Remedy_Closed_Resolved_current_year_cleaned.csv --text-columns "Detailed_Description,Description,Service_Type,Work_Log_Type" --target-column "Assigned_Group" --metadata-columns "CI,Company" --incident-column "Incident_Number" --min-class-count 5 --output-model models/workflow_model.joblib
```

`Short_Description` is omitted from `--text-columns` for this file since it's 100% null in that export. The smaller legacy snapshot `data/HPD_WorkLog_202605201636.csv` (81 incidents) is still supported with the original defaults:

```bash
python -m src.train --csv data/HPD_WorkLog_202605201636.csv
```

Legacy Excel workbooks are also supported:

```bash
python -m src.train --csv data/Remedy_Closed_Tickets_April.xls --text-columns "Summary*,Priority*,Status*" --target-column "Assigned Group*+" --output-model models/workflow_model_remedy_april.joblib
```

If a dataset contains only one target class, the trainer automatically builds a constant baseline classifier so the artifact can still be used for inference.

#### Slim Remedy bundle (deployed default)

`models/workflow_model.joblib` ships as a slim bundle (~26 MB, down from ~226 MB): only the classifier plus `text_columns`, `target_column` and `reference_labels`. The reference corpus, embeddings, FAISS index and records were removed because similar-case retrieval and source classification run on Databricks Vector Search (local search is off unless `LOCAL_VECTOR_SEARCH_ENABLED=true`). Consequences:

- `/recommend`, `/recommend/generate` and `/recommend/generate/auto` need a summary/description in the ticket; an incident-number-only ticket returns 422 (use `GET /incident/{incident_number}/recommend`, which fetches the ticket from the AR API).
- Incident-number source classification relies on the Databricks lookup, then the `INC\d+` naming pattern.

Retrain slim with `--slim` added to the command above, or slim an existing full bundle (the script also verifies the predictions match):

```bash
python scripts/slim_model.py --input ../models/workflow_model.joblib --output ../models/workflow_model.slim.joblib
```

### IPCenter model (default path: `models/workflow_model_ipcenter.joblib`)

Trained from `data/IPCenter_Last_2_Months_ticket.csv`, a separate ticketing source (same concept as Remedy, different schema). Target label is `IPradar_Department` (the equivalent of `Assigned_Group`); 169 incidents, 13 classes; top-1/top-3/top-5 accuracy 70.6% / 85.3% / 94.1%:

```bash
python -m src.train --csv data/IPCenter_Last_2_Months_ticket.csv --text-columns "IPradar_Description,LogEntry" --target-column "IPradar_Department" --metadata-columns "IPRadar_Priority,IPRadar_Client" --incident-column "IPim_ID" --min-class-count 3 --output-model models/workflow_model_ipcenter.joblib
```

**Important:** always pass `--output-model` explicitly when training a non-default dataset. Each call only writes to the path you specify — it never overwrites the other model.

## IPcenter Databricks Vector Search

Remedy and IPCenter share `DATABRICKS_VS_ENDPOINT_NAME` but use separate indexes.
Other `DATABRICKS_VS_*` index settings continue to select Remedy. Configure IPCenter in `.env`:

```dotenv
USE_DATABRICKS_VECTOR_SEARCH=true
DATABRICKS_VS_ENDPOINT_NAME=im_remedy_rag
IPCENTER_DATABRICKS_VS_INDEX_NAME=dev_asl_dlh_eo.incident_management_remedy.incident_search_ipcenter_index
IPCENTER_DATABRICKS_VS_TEXT_COLUMN=search_text
IPCENTER_DATABRICKS_VS_WORKFLOW_COLUMN=assigned_group
IPCENTER_DATABRICKS_VS_COLUMNS=record_id,source_system,incident_number,ipradar_id,search_text,description,log_entry,assigned_group,priority,company,updated_at
```

Use the fully qualified index name for the target environment.
Reuse `DATABRICKS_HOST` and the existing Key Vault/token configuration; do not
put credentials in source control. Restart the API after configuration changes.

`POST /incident-management/ipcenter/recommend/generate` accepts native IPcenter
fields or canonical `description`/`log_entry` fields. ID-only payloads such as
`{"ticket":{"IPim_ID":"123"},"retrieval_mode":"databricks"}` hydrate the ticket
from the IPCenter index, checking `incident_number` then `ipradar_id`.
`GET /incident-management/incident/123/recommend?retrieval_mode=databricks`
also supports live IPcenter lookup. The local classifier model is still required.

Department and customer filters are pushed into Vector Search as `assigned_group`
and `company`. The proposed IPcenter schema has no `ci` field. Explicit
`databricks` retrieval reports unsupported filters/configuration/query failures
rather than silently switching backends. `auto` can fall back to local retrieval
when the remote index is empty or unavailable; returned case `source` identifies
the backend. Returned `log_entry` supplies resolution evidence to the LLM.

During initial sync, an empty ID lookup means the record is not yet available,
not that it definitively does not exist. Local records remain a fallback.
Source classification uses both configured remote indexes; when either query
fails, both scores fall back locally. When either configured remote index has
no text match, classification returns Unknown rather than inferring a source
from incomplete coverage. Similarity-share confidence is a heuristic, not a
calibrated probability; validate thresholds and retrieval quality after sync.

Focused tests (run from `incidentmanagement`):

```bash
python -m pytest tests/test_predict.py tests/test_classify_source.py tests/test_api_generate.py tests/test_llm.py -o pythonpath=.
```

## Local Embedding Model

Embedding generation (`src/embeddings.py`) uses `sentence-transformers/all-MiniLM-L6-v2` and prefers a local vendored copy at `changemanagement/models/all-MiniLM-L6-v2/` (`EMBED_MODEL_DIR` in `src/config.py`, overridable via env var) so training doesn't require network access to huggingface.co. Falls back to downloading from the hub if that local copy isn't present.

## Run API

```bash
python -m uvicorn src.api:app --app-dir . --reload --host 0.0.0.0 --port 8000
```

## API Example

`POST /incident-management/recommend` (Remedy model)

```json
{
  "ticket": {
    "Short_Description": "Unable to connect to VPN from remote network",
    "Detailed_Description": "User reports MFA succeeds but VPN tunnel drops immediately.",
    "Description": "Investigate access and network path for remote VPN issue.",
    "Service_Type": "User Service Restoration",
    "Work_Log_Type": "13500"
  },
  "top_k": 3
}
```

`GET /incident-management/incident/source` classifies which ticketing source an
incident belongs to — `Remedy` or `IPCenter`. Accepts any one of `incident_number`, `summary`, or
`detailed_description` as query params — at least one is required.

By default it classifies by `incident_number`: exact match against both trained models'
historical reference records → `verified: true`; otherwise falls back to the naming convention
(Remedy = `INC<digits>`, IPCenter = plain digits).

```json
{
  "incident_number": "INC000005423710",
  "source": "Remedy",
  "confidence": 1.0,
  "method": "reference_lookup",
  "verified": true
}
```

Pass `summary` and/or `detailed_description` as query params to classify by text instead — the text's
best semantic similarity is compared against each model's historical corpus (FAISS when available,
TF-IDF otherwise) and the stronger match wins; `confidence` reflects how dominant that match was
relative to the other source.

```
GET /incident-management/incident/source?summary=VPN+tunnel+drops+after+MFA+succeeds
```

```json
{
  "incident_number": null,
  "input_text": "VPN tunnel drops after MFA succeeds",
  "source": "Remedy",
  "confidence": 0.87,
  "method": "text_similarity",
  "verified": false,
  "similarity_scores": {"Remedy": 0.74, "IPCenter": 0.11}
}
```

`POST /incident-management/ipcenter/recommend` (IPCenter model, same request/response shape)

```json
{
  "ticket": {
    "IPradar_Description": "VMware HostSystem status is warning, failover event detected"
  },
  "top_k": 3
}
```

`/incident-management/ipcenter/recommend/generate` is the IPCenter equivalent of `/recommend/generate` below — same LLM-driven RAG-lite flow, served from the IPCenter model/FAISS index.

## LLM-Driven Generation (RAG-lite)

This project now supports a grounded generation path without requiring a separate vector database.
It uses:

- classifier top candidates from the trained model
- similar historical tickets retrieved from the trained dataset
- an LLM to generate rationale, next steps, and human-review signal

Set environment variables.

**Databricks model serving (recommended):**

```bash
DATABRICKS_ENDPOINT_URL=https://adb-1462901406681772.12.azuredatabricks.net/serving-endpoints/databricks-claude-sonnet-4-5/invocations
DATABRICKS_TOKEN=your_databricks_pat_or_sp_secret
LLM_MODEL=databricks-claude-sonnet-4-5
LLM_MIN_CONFIDENCE=0.55
LLM_TIMEOUT_SEC=180
```

**OpenAI-compatible fallback** (used only when `DATABRICKS_ENDPOINT_URL` is not set):

```bash
LLM_API_KEY=your_openai_key
LLM_API_BASE=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
LLM_MIN_CONFIDENCE=0.55
LLM_TIMEOUT_SEC=60
```

Call `POST /incident-management/recommend/generate` with the same payload as `/incident-management/recommend` (or `POST /incident-management/ipcenter/recommend/generate` for the IPCenter model).

To classify the source and generate in one request, call
`POST /incident-management/recommend/generate/auto` with the same request body.
The response includes the generated recommendation plus `source`, `source_confidence`,
`source_method`, and `source_verified`. Unknown or low-confidence classifications return
HTTP 409 with source details so the caller can ask the user to select Remedy or IPCenter.

```json
{
  "ticket": {
    "Incident_Number": "INC000005423710",
    "Short_Description": "VPN unstable",
    "Detailed_Description": "Tunnel drops after MFA"
  },
  "top_k": 3,
  "retrieval_mode": "auto"
}
```

You can also control the returned retrieved cases with `retrieved_case_mode`:

- `full` returns the entire original historical row
- `selected` returns a curated subset of useful columns
- `minimal` omits the row payload and returns similarity metadata only

Example:

```json
{
  "ticket": {
    "Short_Description": "VPN unstable",
    "Detailed_Description": "Tunnel drops after MFA",
    "Description": "User cannot connect from home",
    "Service_Type": "User Service Restoration",
    "Work_Log_Type": "13500"
  },
  "top_k": 3,
  "retrieved_case_mode": "selected"
}
```

Example response includes:

- `best_workflow`
- `confidence`
- `rationale`
- `next_steps`
- `needs_human_review` (currently always `true` to enforce manual validation)
- `model_recommendations`

When `LLM_MIN_CONFIDENCE` is not met, the endpoint automatically falls back to classifier-only decisioning and marks:

- `fallback_applied=true`
- `decision_source=classifier_fallback`

## Audit Logging

The `/recommend/generate` endpoint writes audit logs (logger name `workflow_recommender.audit`) including:

- generation prompt
- classifier candidates
- retrieved similar cases
- raw LLM output
- final decision and fallback status

## Do You Need Full RAG?

Not immediately for your current dataset size. The built-in retrieval over historical tickets is sufficient to start.
Move to full RAG (vector DB + embeddings service) when ticket volume grows, multi-source knowledge is needed, or latency/traceability requirements become stricter.

## Run Tests

```bash
pytest -q
```
