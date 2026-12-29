# Operations Automation Portal

Unified web application for two operations workflows:

- Incident Management
- Change Request Assistant with MOP generation

## Frontend

React + TypeScript + Vite powers a single-page interface with tab-based module switching.

### Incident Management

- Keeps the existing incident recommendation workflow intact
- Supports incident number, summary, and description inputs
- Calls the incident recommendation API through the Vite `/recommend` proxy

### Change Request Assistant

- Accepts change summary, change body, point of contact, and change type
- Calls the Flask API at `http://localhost:5000/generate-mop`
- Displays generated MOP content, implementer notes, and confidence score

## Backend

Flask provides the `POST /generate-mop` endpoint with CORS enabled. The backend calls a Databricks serving endpoint and returns the normalized response back to the UI.

## Tech Stack

- React 18
- TypeScript
- Vite
- Python
- Flask
- Flask-CORS

## Runtime Requirements

- Node.js 20.19+ preferred
- Python 3.10+

## Frontend Setup

```bash
npm install
npm run dev
```

The Vite app runs on the local URL shown in the terminal, typically `http://localhost:5173`.

## Backend Setup

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

The Flask API runs at `http://localhost:5000`.

## Databricks Configuration

Set these environment variables before starting `app.py`:

```powershell
$env:DATABRICKS_HOST="https://<your-workspace>.cloud.databricks.com"
$env:DATABRICKS_TOKEN="<your-databricks-pat>"
$env:DATABRICKS_SERVING_ENDPOINT="<your-serving-endpoint-name>"
```

Optional:

```powershell
$env:DATABRICKS_TIMEOUT_SECONDS="60"
```

The backend sends a prompt to:

```text
POST {DATABRICKS_HOST}/serving-endpoints/{DATABRICKS_SERVING_ENDPOINT}/invocations
```

The UI now calls `/generate-mop` through the Vite proxy, so the Databricks token stays on the backend.

## Build Frontend

```bash
npm run build
```

## Project Structure

```text
src/
  App.tsx
  components/
    IncidentUI.tsx
    ChangeRequestUI.tsx
  main.tsx
  styles.css
app.py
requirements.txt
```
