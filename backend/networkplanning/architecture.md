# Network Planning Architecture

> Current-state reference for the Network Planning application. This document describes only the Network Planning backend and its companion frontend. It is intentionally implementation-focused so a new engineer can understand the data flow, business rules, local development workflow, and known gaps without reading the entire repository first.
>
> **Last reviewed:** September 2026
>
> **Important scope note:** The frontend is maintained in a separate repository at `C:\Users\ad66668\OneDrive - Lumen\Desktop\NP-FRONTEND\ent-mcp-hub-ui`. The backend described here is in `networkplanning/` inside the `ent-mcp-hub-tool` repository.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [System Context](#2-system-context)
3. [Repository Layout](#3-repository-layout)
4. [Runtime and Entrypoints](#4-runtime-and-entrypoints)
5. [End-to-End Request Flow](#5-end-to-end-request-flow)
6. [Frontend Architecture](#6-frontend-architecture)
7. [Backend API](#7-backend-api)
8. [Data Sources and Storage](#8-data-sources-and-storage)
9. [SQL Query Layer](#9-sql-query-layer)
10. [Blocking Logic](#10-blocking-logic)
11. [Disconnect Logic](#11-disconnect-logic)
12. [Historical Trends](#12-historical-trends)
13. [AI Insights and Recommendations](#13-ai-insights-and-recommendations)
14. [Notes, Alerts, and Notifications](#14-notes-alerts-and-notifications)
15. [Configuration](#15-configuration)
16. [Security and Operational Boundaries](#16-security-and-operational-boundaries)
17. [Local Development](#17-local-development)
18. [Testing and Validation](#18-testing-and-validation)
19. [Known Limitations and Technical Debt](#19-known-limitations-and-technical-debt)
20. [Change Guidance](#20-change-guidance)
21. [Appendix: API Examples](#appendix-api-examples)

---

## 1. Executive Summary

Network Planning is a capacity-planning dashboard for telephone trunk groups. It helps planners answer two operational questions:

1. **Blocking:** Which trunk groups are approaching or exceeding capacity, and should they be augmented, monitored, or left alone?
2. **Disconnect:** Which trunk groups have DS0 capacity that can be disconnected, and what savings are available?

The system has two cooperating applications:

- **Backend:** Python/FastAPI routes under `/networkplanning`. The backend reads operational data from SQL Server, applies the authoritative blocking/disconnect rules, calculates trends and recommendations, and returns JSON.
- **Frontend:** Next.js/React dashboard under `/network-planning`. The frontend calls the backend directly, aggregates planner-level views, renders charts/tables/modals, applies filters and pagination, and calculates DS0 forecast projections.

```mermaid
flowchart LR
  U[Network Planner] --> UI[Next.js Network Planning Dashboard]
  UI -->|HTTP JSON| API[FastAPI /networkplanning router]
  API --> DS[Python data_service.py]
  DS --> SQL[(SQL Server<br/>SWATStrategicPlanning)]
  DS --> KV[Azure Key Vault<br/>database credentials]
  DS --> DB[(Optional local SQLite<br/>notes/cache models)]
  DS --> AI[Rules engine + optional Databricks LLM]
```

### Current source of truth

- **Live dashboard data:** SQL Server queries plus the active functions in `networkplanning/src/utils/data_service.py`.
- **Frontend behavior:** `src/modules/network-planning/pages/page.tsx` in the separate frontend repository.
- **Not current runtime sources:** the legacy `rules_engine.py`, `trend_engine.py`, ORM models, scheduler, and notification service are present but are not wired into the deployed FastAPI request path.

---

## 2. System Context

### 2.1 Host application

Network Planning is not a standalone FastAPI process in the repository. The root `main.py` loads it dynamically as the package name `network_planning` and includes its router when `ENABLE_NETWORK_PLANNING` is enabled.

The root application also hosts the generic MCP server and may host Change Management. The Network Planning router is isolated under the `/networkplanning` prefix.

```mermaid
flowchart TD
  MAIN[ent-mcp-hub-tool/main.py] --> FLAGS[Environment feature flags]
  FLAGS -->|enabled| NP[networkplanning/src/tools/api.py]
  MAIN --> MCP[Generic MCP ASGI application]
  NP --> ROUTES[/networkplanning/*]
```

### 2.2 Environment enablement

`APP_ENV` selects the shared environment configuration under `ent_mcp_server_generic/src/config/`.

| Environment | Network Planning status |
|---|---|
| Development | Enabled |
| Non-production | Enabled |
| Production | Disabled in the current configuration |

### 2.3 Major external dependencies

| Dependency | Purpose | Access path |
|---|---|---|
| SQL Server `SWATStrategicPlanning` | Blocking, disconnect, trunk, traffic, goal, and report data | `pyodbc`, credentials from Azure Key Vault |
| Azure Key Vault | Database credentials and optional Databricks token | Managed identity / chained Azure credential |
| Databricks | Optional natural-language recommendation enrichment | HTTPS API, token loaded at configuration import |
| Local SQLite | Intended application-owned notes, cache, alerts, and snapshots | SQLAlchemy; not used by the main request path |
| Browser frontend | Planner dashboard and user interaction | Direct HTTP calls to FastAPI |

---

## 3. Repository Layout

### 3.1 Backend

```text
networkplanning/
  architecture.md                 This document
  requirements.txt                Python dependencies for the module
  trunk_dashboard.db              Checked-in SQLite artifact; currently empty
  src/
    __init__.py
    tools/
      api.py                      FastAPI router and endpoint definitions
    config/
      Query/
        blocking.sql              Latest blocking report rows
        blocking-zdata.sql        Daily blocking trend query
        disconnect.sql             Latest disconnect report rows
        disconnect-zdata.sql       Daily disconnect trend query
    utils/
      ai_insights.py              Deterministic recommendation + optional LLM text
      config.py                   Environment values and thresholds
      data_service.py             Active data access and business logic
      db.py                       SQL Server and local SQLite connections
      models.py                   Intended local SQLite ORM models
      notification_service.py     Legacy alert delivery service
      rules_engine.py             Legacy rules-based pipeline
      scheduler.py                Legacy APScheduler integration
      seed_notes.py               Excel-to-SQLite note importer
      trend_engine.py             Legacy trend analysis pipeline
```

### 3.2 Frontend

```text
C:\Users\ad66668\OneDrive - Lumen\Desktop\NP-FRONTEND\ent-mcp-hub-ui\
  src/app/network-planning/
    layout.tsx                    Route wrapper
    page.tsx                      Route wrapper for the module page
  src/modules/network-planning/
    pages/layout.tsx              Module auth, shell, and layout
    pages/page.tsx                Main dashboard client component
    pages/trendTable.module.css   Trend table scrollbar styles
    pages/__tests__/page.test.tsx Minimal smoke test
    components/Sidebar.tsx        Module sidebar
```

The frontend module is intentionally described here because it is the user-facing half of Network Planning, but frontend source changes must be made in the separate frontend repository.

---

## 4. Runtime and Entrypoints

### 4.1 Backend entrypoint

The backend process starts from the repository root:

```powershell
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

`main.py` performs these steps:

1. Imports the shared environment flags.
2. Adds `ent_mcp_server_generic` to `sys.path`.
3. Imports the generic MCP ASGI application.
4. Dynamically loads `networkplanning/src` under the package name `network_planning`.
5. Imports `network_planning.tools.api.router`.
6. Includes the router when Network Planning is enabled.
7. Adds global CORS middleware.

The dynamic package name is necessary because several components in the larger repository use a package named `src`.

### 4.2 Backend router

`networkplanning/src/tools/api.py` declares:

```python
router = APIRouter(prefix="/networkplanning", tags=["Network Planning"])
```

Each endpoint delegates to `data_service.py`. Most handlers convert unexpected exceptions into HTTP 500 responses containing the exception text.

### 4.3 Frontend entrypoint

The Next.js route is:

```text
/network-planning
```

The route wrappers delegate to the module implementation:

- `src/app/network-planning/layout.tsx`
- `src/app/network-planning/page.tsx`
- `src/modules/network-planning/pages/layout.tsx`
- `src/modules/network-planning/pages/page.tsx`

The module runs as a client-side dashboard. It currently places API calls, response transformations, filters, calculations, charts, modals, and most workflow state in the single `pages/page.tsx` component.

---

## 5. End-to-End Request Flow

```mermaid
sequenceDiagram
  participant P as Planner
  participant F as Next.js dashboard
  participant A as FastAPI router
  participant S as data_service.py
  participant K as Azure Key Vault
  participant DB as SQL Server
  participant L as Optional Databricks

  P->>F: Open /network-planning
  F->>A: GET /networkplanning/planners
  A->>S: get_blocking_cards()
  S->>K: Load database credentials if needed
  S->>DB: Execute blocking.sql
  DB-->>S: Report rows
  S-->>A: Planner names
  A-->>F: JSON
  F->>A: Request planner summaries/cards/trunks/disconnect data
  A->>S: Selected data-service function
  S->>DB: Execute parameterized or report query
  DB-->>S: SQL rows
  S-->>A: JSON-safe response
  A-->>F: JSON
  F-->>P: Cards, tables, charts, filters
  P->>F: Open trend or AI insight
  F->>A: GET /trend or GET /ai/insight
  A->>S: Trend/recommendation pipeline
  S->>DB: Daily history and latest report data
  opt Recommendation enrichment
    S->>L: Optional anonymized/scaled recommendation request
    L-->>S: Natural-language enrichment
  end
  S-->>A: Trend or insight JSON
  A-->>F: Modal data
```

### Data ownership rule

SQL Server owns operational values. The frontend must not recalculate an authoritative report value when the backend already returns it. Frontend calculations are appropriate for presentation-only behavior such as filtering, pagination, chart projections, and executive aggregation.

This distinction is important for disconnect metrics:

- The planner page uses the latest `DiscoReport` snapshot.
- The historical trend chart contains older snapshots.
- The trend summary fields are aligned to the latest available snapshot, while the historical arrays retain prior values for charting.

---

## 6. Frontend Architecture

### 6.1 Framework and shared shell

| Concern | Current implementation |
|---|---|
| Framework | Next.js 16.3.2 with App Router |
| UI runtime | React 19.2.4, TypeScript 5 |
| Local module state | React `useState` in the page component |
| Shared state | Zustand Disconnect store for current user/sidebar only |
| Charts | Recharts |
| Styling | Tailwind CSS plus inline styles |
| Authentication shell | Shared MSAL/AuthGate and ProtectedGate |
| Testing | Jest/Testing Library and Playwright infrastructure |
| Production output | Next.js standalone server |

### 6.2 Authorization behavior

The module layout:

1. Reads the current user from the shared Disconnect store.
2. Initializes default values if no user exists:
   - `selectedRole = "order-entry"`
   - `selectedNetwork = "GREEN"`
3. Calls the shared store login function.
4. Wraps the page in `AuthGate` and `ProtectedGate`.
5. Allows the Network Planning module only when the role/network combination is `order-entry`/`GREEN`.
6. Redirects unauthorized users to `/home?unauthorized=1`.

The application also applies a global authentication gate through `ClientWrapper`, so authentication is currently enforced at both the global shell and module layout.

### 6.3 Navigation

The shared navigation registers:

| Property | Value |
|---|---|
| Module ID | `network-planning` |
| Base path | `/network-planning` |
| Title | `Voice Planning Operations Dashboard` |
| Default route | `/network-planning` |
| Sidebar items | One Network Planning item |

The module sidebar supports mobile slide-in behavior and uses the shared sidebar state.

### 6.4 Dashboard views

#### Executive view

Initial state is `view = "executive"` with `selectedPlanner = "all"`.

The frontend:

1. Loads the planner list.
2. Calls blocking and disconnect summary endpoints for each planner.
3. Aggregates the planner summaries.
4. Displays planner count, blocking totals, utilization thresholds, and disconnect savings.
5. Renders a planner risk matrix and planner-level charts.
6. Lets the user open a planner from a dropdown, risk row, or top disconnect planner row.

#### Planner view

Selecting a planner changes to `view = "planner"` and loads:

- Blocking cards and blocking summary
- Deduplicated blocking trunks
- Disconnect opportunities and disconnect summary
- Snapshot date and planner KPIs
- Mode-specific lists, charts, and recommendations

The view can also be selected by URL parameters:

```text
/network-planning?planner=<planner-name>&view=planner
```

#### Blocking mode

The blocking view includes:

- My Actions Today
- Data Insights
- Top utilization trunk groups
- Trunk Group Recommendations
- Search by TGCLLI/ZCLLI
- Status filters
- Pagination and expandable details
- Historical blocking trend modal
- AI insight modal
- Add Note modal

#### Disconnect mode

The disconnect view includes:

- Disconnect KPI cards and breakdown
- Savings opportunity chart
- Opportunity category filters
- TGCLLI/ZCLLI search
- Pagination and expandable details
- Historical disconnect trend modal
- DS0 forecast controls
- AI insight modal
- Add Note modal

Disconnect categories shown in the UI are `SAVINGS_OPPORTUNITY`, `NON_SAVING_OPPORTUNITY`, `OK`, and `IN_PROGRESS`.

### 6.5 Frontend API configuration

The dashboard reads `NEXT_PUBLIC_NETWORK_PLANNING_API_URL` from the frontend environment. It removes a trailing slash before appending paths.

Typical values:

```text
Development:
NEXT_PUBLIC_NETWORK_PLANNING_API_URL=http://localhost:8000/networkplanning/

Configured deployed value:
NEXT_PUBLIC_NETWORK_PLANNING_API_URL=https://capp-mcp-eo-non-prod-eastus2-06.blacktree-7d03e2a6.eastus2.azurecontainerapps.io/networkplanning
```

The frontend calls the backend directly from the browser. It does not use a Next.js API proxy and does not add a Network Planning-specific bearer token to these fetches. Backend CORS must therefore allow the actual frontend origin.

---

## 7. Backend API

All routes below are prefixed with `/networkplanning`.

| Method | Route | Purpose |
|---|---|---|
| GET | `/` | API metadata and data-source list |
| GET | `/planners` | Planner names from the latest blocking cards |
| GET | `/blocking/summary?planner=<name>` | Blocking KPI summary |
| GET | `/blocking/cards?planner=<name>` | Latest blocking report cards |
| GET | `/blocking/trunks?planner=<name>` | Deduplicated trunk metrics and labels |
| GET | `/blocking/disconnect?planner=<name>` | Latest disconnect opportunities |
| GET | `/disconnect/summary?planner=<name>` | Disconnect counts and savings |
| GET | `/trend?tgclli=<id>&mode=blocking&zclli=<id>` | Blocking daily history |
| GET | `/trend?tgclli=<id>&mode=disconnect&zclli=<id>` | Disconnect daily history and snapshots |
| GET | `/ai/insight?zclli=<id>&mode=blocking` | Blocking recommendation and insight |
| GET | `/ai/insight?zclli=<id>&mode=disconnect` | Disconnect recommendation and insight |

### Request identifier rules

- Blocking reports and blocking trends are keyed primarily by `TGCLLI`.
- Disconnect report rows are returned by `TGCLLI` but disconnect trends use `ZCLLI` for daily traffic because one ZCLLI can represent multiple trunk groups and `DiscoReport` may use the literal `Multiple` TGCLLI.
- Disconnect trend requests pass both `ZCLLI` and the selected `TGCLLI`. The query uses the selected TGCLLI when available and falls back to `Multiple`, preventing duplicate or incorrect report-row matches.

### Error behavior

- Missing/blank trend identifiers return no data from the service layer.
- AI insight requests return 404 when no matching trunk data is available.
- Most unexpected service errors are returned as HTTP 500 with the raw exception string.

---

## 8. Data Sources and Storage

### 8.1 SQL Server connection

`networkplanning/src/utils/db.py` creates the operational connection using:

- Database: `SWATStrategicPlanning`
- Server default: `awuse2sqlnwp1.ctl.intranet,7114`
- Driver: ODBC Driver 17 for SQL Server
- Encryption: enabled
- Certificate trust: enabled
- Autocommit: enabled
- Connection timeout: 10 seconds
- Credentials: loaded from Azure Key Vault

The code documents this connection as read-only. Network Planning does not insert, update, or delete operational SQL Server records.

Credential lookup uses a chained Azure credential with managed identity, Azure Developer CLI, and Azure CLI fallbacks. The Key Vault URL and secret names are environment-configurable.

### 8.2 Operational tables used by SQL

The active SQL files read from these logical sources:

| Source | Role |
|---|---|
| `dbo.BlockingReport` | Latest blocking report metrics and planner rows |
| `dbo.DiscoReport` in `SWATStrategicPlanning` | Latest disconnect opportunities and historical snapshots |
| `dbo.CTLTrunkGroup` | Trunk group metadata, DRE, goal utilization, TGCLLI/ZCLLI relationship |
| `dbo.CTLTGDaily` | Daily utilization, MOU, overflow, and deflection history |

### 8.3 Local SQLite and ORM models

`trunk_dashboard.db` is intended to store application-owned data separate from SQL Server. The ORM models define:

- `planner_note`
- `recommendation_cache`
- `alert_log`
- `trend_snapshot`

The checked-in SQLite file is currently an empty/zero-byte artifact. The main HTTP API does not create these tables at startup and does not use them for its active data path.

`get_our_db()` and `get_our_session()` are available for future application-owned persistence, but they are not part of the current dashboard request flow.

---

## 9. SQL Query Layer

SQL is stored as separate files and loaded at runtime by `data_service.py`. This keeps the large operational queries outside Python and means SQL changes affect behavior without changing the service module.

### 9.1 `blocking.sql`

Purpose: return recent blocking report rows for cards and planner discovery.

Behavior:

- Reads `BlockingReport`.
- Joins `CTLTrunkGroup` for goal utilization.
- Filters to the most recent 30-day window in the current SQL.
- Orders by report date descending, then planner and identifiers.
- Returns active/installed/required capacity, MOU, overflow, utilization, DRE, cost, notes, and identifiers.
- The service keeps only the newest report date for card output.

Some comments/API descriptions still say “two weeks”; the current SQL window is 30 days.

### 9.2 `blocking-zdata.sql`

Purpose: return daily blocking trend data for one TGCLLI.

Behavior:

- Reads up to 180 days from `CTLTGDaily`.
- Filters to `Network = 'CTL FGD'` in the current query.
- Aggregates daily utilization, ingress/egress utilization, ingress/egress MOU, overflows, deflections, and active DS0s.
- Joins trunk metadata and goal utilization.
- Is parameterized by TGCLLI.

### 9.3 `disconnect.sql`

Purpose: return current disconnect opportunities.

Behavior:

- Reads the precomputed `DiscoReport` values.
- Filters report dates to the last 8 days.
- Returns capacity, pending changes, utilization, goal DS0s, needed disconnects, costs, savings, notes, and identifiers.
- Orders newest report date first.
- `get_disconnect_trunks()` selects the newest report date across the returned rows.

The API docstring says “last 4 weeks,” but the SQL currently uses 8 days.

### 9.4 `disconnect-zdata.sql`

Purpose: combine 180 days of daily traffic with sparse disconnect report snapshots for a ZCLLI.

```mermaid
flowchart TD
  D[CTLTGDaily by ZCLLI/date] --> J[Daily180]
  R[DiscoReport by ZCLLI/report date] --> C[DiscoCandidates]
  C --> W[One candidate per report date]
  J --> L[Left join on traffic date]
  W --> L
  L --> O[Trend rows]
```

Current matching rule:

1. Partition report rows by report date.
2. Prefer a row whose `FinalTGCLLI` or `TGCLLI` matches the requested TGCLLI.
3. Otherwise prefer the literal `Multiple` TGCLLI row.
4. Otherwise use a deterministic remaining row.
5. Join the selected row to the daily traffic date.

This rule prevents multiple report rows from multiplying a single daily traffic row. It also keeps the trend request aligned with the planner row selected in the disconnect page.

The query uses `DiscoReport.GoalUtil` as the authoritative goal when present, falling back to the average trunk-group goal and finally `0.85`.

---

## 10. Blocking Logic

### 10.1 Blocking cards

`get_blocking_cards(planner)`:

1. Executes `blocking.sql`.
2. Finds the first/latest report date.
3. Drops rows from older report dates.
4. Applies the optional planner filter.
5. Converts SQL values to JSON-safe dictionaries.

The result is a row-oriented report view, not a ZCLLI-deduplicated view.

### 10.2 Blocking trunk aggregation

`get_blocking_trunks(planner)`:

1. Executes the blocking report query.
2. Keeps the latest row per relevant trunk/report grouping.
3. Builds candidate metrics including active, installed, pending, required, MOU, overflow, DRE, utilization, cost, and dates.
4. Groups candidates by ZCLLI.
5. Keeps the highest-priority label for each ZCLLI.
6. Adds latest trend-derived utilization metadata where available.

### 10.3 Blocking label precedence

The active label logic is priority-based. The first applicable rule wins:

| Priority | Label | Condition |
|---:|---|---|
| 1 | `OOS` | Installed DS0s differ from active DS0s |
| 2 | `IN_PROGRESS` | Pending DS0s exist |
| 3 | `AUGMENT` | Utilization is above goal and ingress is at least the configured floor |
| 4 | `AUGMENT` | MOU exceeds theoretical capacity |
| 5 | `OK` | Utilization is at or below goal |
| 6 | `OK` | Ingress is below the ingress floor |
| 7 | `OK` | Egress-dominant traffic with DRE and no overflow |
| 8 | `OK` | Existing DRE covers ingress |
| 9 | `MONITOR` | No previous rule applies |

The current defaults include:

- Default goal utilization: `0.85`
- Ingress floor: `100 MOU`
- Ingress augment minimum: `500 MOU`
- Overflow minimum: `200`
- Egress dominance ratio: `10x`
- T1/DS0 block size: `24 DS0s`

The separate `rules_engine.py` contains older logic and is not the source of the live labels returned by the API.

### 10.4 Blocking summary

`get_blocking_summary(planner)` derives its counts from `get_blocking_trunks()`:

- Total trunk/ZCLLI count
- Count at or above 75% utilization
- Count at or above 90% utilization
- Total active DS0s
- Number of `AUGMENT` labels as `total_blocking_points`
- Average `AUGMENT` label count per returned trunk
- Report date

`total_blocking_points` is a computed label count, not the raw `BlockingPoints` value from SQL.

---

## 11. Disconnect Logic

### 11.1 Current disconnect page

`get_disconnect_trunks(planner)`:

1. Executes `disconnect.sql`.
2. Finds the newest report date.
3. Keeps only rows from that snapshot.
4. Applies the optional planner filter.
5. Converts a negative SQL `NeededDisco` into a positive display value.
6. Uses SQL `Savings` as the current savings value.
7. Returns the report’s capacity and utilization values.

The source convention is:

- Negative `NeededDisco`: real disconnect opportunity.
- Zero or positive `NeededDisco`: no disconnect opportunity.

### 11.2 Disconnect categories

| Category | Current rule |
|---|---|
| `IN_PROGRESS` | Pending DS0 value is negative |
| `SAVINGS_OPPORTUNITY` | Needed disconnects are positive and savings are positive |
| `NON_SAVING_OPPORTUNITY` | Needed disconnects are positive and savings are zero |
| `OK` | No pending disconnect and no opportunity |

### 11.3 Disconnect summary

`get_disconnect_summary(planner)` aggregates the latest opportunities:

- `total_savings`
- `savings_count`
- `non_saving_count`
- `in_progress_count`
- `ok_count`

### 11.4 Needed Disco consistency rule

The planner page and trend modal must use the same current snapshot semantics:

- Planner summary: latest `DiscoReport` snapshot.
- Trend chart: historical sparse snapshots over the daily traffic series.
- Trend summary fields (`total_ds0_opportunities` and `total_potential_savings`): latest available snapshot, not the historical maximum.

This prevents a historical peak such as `48 DS0 / $1,691` from being presented as the current value when the planner currently shows `24 DS0 / $846`. The historical chart may still contain the older peak by design.

---

## 12. Historical Trends

### 12.1 Blocking trend response

`GET /networkplanning/trend?tgclli=<TGCLLI>&mode=blocking` returns:

- Daily dates
- Overall utilization percentage
- Ingress and egress utilization percentages
- Goal utilization percentage
- Total, ingress, and egress MOU
- Overflows
- Deflections
- Verdict and explanatory text
- DRE/active metadata where available

Blocking verdict thresholds:

| Verdict | Rule |
|---|---|
| `CRITICAL` | Maximum utilization >= 95% |
| `HIGH` | Maximum utilization >= 85% |
| `ELEVATED` | Maximum utilization >= 75% |
| `NORMAL` | Otherwise |

### 12.2 Disconnect trend response

`GET /networkplanning/trend?tgclli=<TGCLLI>&mode=disconnect&zclli=<ZCLLI>` returns:

- Daily dates and utilization series
- Ingress/egress utilization
- Ingress/egress MOU
- Overflow and deflection series
- Sparse `needed_ds0s` values
- Sparse savings values
- Goal utilization, DRE, and actual TGCLLI list
- Current opportunity summary fields
- Verdict and explanatory text

Disconnect verdicts:

| Verdict | Rule |
|---|---|
| `STABLE` | No snapshots, or latest snapshot has no opportunity |
| `OPPORTUNITY` | Opportunities occur in at least half of known snapshots |
| `POTENTIAL` | Opportunity is intermittent |

### 12.3 Frontend trend behavior

The frontend renders trends with Recharts and supports:

- Graph and table views
- Metric tabs
- Visibility checkboxes
- Ingress/egress/overall utilization
- Goal utilization
- Ingress/egress MOU
- Overflow and deflections
- Weekend exclusion
- Custom tooltips
- Projection overlays
- DS0 adjustment forecasts

### 12.4 Legacy trend engine

`trend_engine.py` contains an older 120-day analysis model with slope, MOU/call change, overflow spike, loop suspicion, and days-to-threshold calculations. It expects `get_trend_history()` and `get_master_data()`, which are not present in the active data service. It should not be treated as the current `/trend` implementation without reworking its dependencies.

---

## 13. AI Insights and Recommendations

### 13.1 Request path

The AI endpoint selects one of two service functions:

```text
mode=blocking   -> get_ai_insight(zclli)
mode=disconnect -> get_disconnect_ai_insight(zclli)
```

The service:

1. Loads the current blocking or disconnect record.
2. Loads the corresponding trend series.
3. Calculates peak, average, median, high-utilization days, and growth rate.
4. Calculates a P95 utilization value.
5. Passes current capacity, utilization, goal, DRE, MOU, overflow, and trend context to `ai_insights.py`.
6. Adds trend metrics and recommendation metadata to the response.

### 13.2 Deterministic recommendation logic

The recommendation engine is always used. It:

- Accepts utilization as a decimal or percentage and normalizes it.
- Calculates capacity required to reach the goal.
- Rounds augmentation up to a multiple of 24 DS0s.
- Rounds disconnects down to a multiple of 24 DS0s.
- Produces `augment`, `disconnect`, `hold`, or `no_data` outcomes.

Special cases include:

- No ingress with egress traffic: hold/no augment.
- Ingress-dominant traffic: active DS0 augmentation when required.
- Mixed traffic with required augmentation and no DRE: recommend DRE where applicable.
- Existing DRE covering average ingress: hold.
- Existing DRE not covering ingress: recommend active augmentation.

### 13.3 Optional Databricks enrichment

For eligible recommendations, the service may call Databricks:

- The ZCLLI is SHA-256 hashed before external use.
- Counts are scaled before prompt construction.
- The response is rejected if it leaks the scaled values.
- The actual deterministic recommendation quantity is appended locally.
- If Databricks is unavailable, the deterministic recommendation remains available.

The response identifies the source as `rules_engine`, `rules_fallback`, or `databricks`.

No provider credential or raw ZCLLI should be added to logs or prompts while changing this integration.

---

## 14. Notes, Alerts, and Notifications

### 14.1 Notes

The ORM defines `PlannerNote`, and `seed_notes.py` can import planner notes from an Excel file. The importer uses a default note type of `MONITOR` and a fixed/fallback snapshot date for the source data.

The current Network Planning HTTP API does not expose note read/write endpoints. The frontend has an Add Note workflow, but the current frontend implementation clears/closes the note panel without a connected backend persistence call. SQL report notes are returned as read-only fields from the report query.

### 14.2 Alerts and notifications

The legacy notification path consists of:

- `scheduler.py`: APScheduler daily cron at `ALERT_TIME`, default `17:00` in `Asia/Kolkata`.
- `notification_service.py`: SMTP email or Teams webhook delivery.
- `AlertLog`: intended local persistence.

The scheduler is not started by `main.py`. The notification service also expects older data-service functions and fields, including `get_master_data()`, that do not exist in the current implementation. Treat this path as inactive until explicitly repaired and wired into application startup.

---

## 15. Configuration

Backend configuration is in `networkplanning/src/utils/config.py` and is loaded with `python-dotenv`.

### 15.1 Database settings

| Variable | Default/purpose |
|---|---|
| `NETWORK` | `CTL FGD` |
| `DB_DSN` | `SWATStrategicPlanning` |
| `DB_SERVER` | `awuse2sqlnwp1.ctl.intranet,7114` |
| `DB_NAME` | `SWATStrategicPlanning` |
| `OUR_DB_PATH` | `trunk_dashboard.db` |
| `AZURE_KEY_VAULT_URL` | Non-production Key Vault default in current config |
| `AZURE_MANAGED_IDENTITY_CLIENT_ID` | Managed identity used for Key Vault |
| `DB_USER_SECRET_NAME` | Database username secret |
| `DB_PASSWORD_SECRET_NAME` | Database password secret |

### 15.2 API/CORS settings

| Variable | Default |
|---|---|
| `API_HOST` | `0.0.0.0` |
| `API_PORT` | `8000` |
| `CORS_ORIGINS` | `*` in module config; root `main.py` separately defines allowed origins |

The root application currently allows the deployed non-production frontend origin and `http://localhost:3000`. When the frontend hostname changes, update the root CORS list as well as any module-level configuration.

### 15.3 Decision thresholds

| Variable | Default | Meaning |
|---|---:|---|
| `DEFAULT_THRESHOLD` | `0.85` | Fallback goal utilization |
| `INGRESS_FLOOR` | `100` | Below this, traffic is treated as low ingress |
| `INGRESS_AUGMENT_MIN` | `500` | Ingress threshold for augment logic |
| `OVERFLOW_MIN` | `200` | Overflow threshold |
| `EGRESS_RATIO` | `10` | Egress dominance multiplier |
| `T1_SIZE` | `24` | DS0s per T1 block |
| `STALE_NOTE_DAYS` | `30` | Intended stale-note alert threshold |
| `SLOPE_ALERT` | `0.002` | Intended trend slope alert threshold |
| `LOOP_CALLS_MIN` | `50000` | Intended loop suspicion call threshold |
| `LOOP_MOU_MAX` | `500` | Intended loop suspicion MOU threshold |
| `OVFL_SPIKE_RATIO` | `3` | Intended overflow spike ratio |
| `OVFL_SPIKE_MIN` | `10000` | Intended overflow spike minimum |

Several active SQL files currently hard-code `CTL FGD` instead of reading `config.NETWORK`.

### 15.4 Databricks settings

The current configuration defines a Databricks host, secret name, model, timeout, temperature, and token limit. The token is retrieved during module import; failure results in an empty token and deterministic fallback behavior.

---

## 16. Security and Operational Boundaries

### 16.1 Credential handling

- SQL Server credentials come from Azure Key Vault, not source code.
- Key Vault access uses Azure identity credentials.
- SQL Server access is intended to be read-only.
- Databricks uses a Key Vault token when available.
- Do not log database credentials, Key Vault values, Databricks tokens, or raw connection strings.

### 16.2 Browser/API boundary

The frontend calls the backend directly from the browser. This means:

- CORS must include the frontend origin.
- Backend errors are visible to the browser and currently may include raw exception text.
- There is no Network Planning-specific authorization header in the frontend fetch calls.
- Production URL and environment configuration must be reviewed before promotion.

### 16.3 Data correctness boundaries

- SQL Server report values are authoritative for current cards and summaries.
- The frontend may aggregate returned summaries for executive display, but should not alter report semantics.
- Trend data is historical and sparse for disconnect report metrics.
- Current disconnect summary values must not be replaced with historical maxima.

---

## 17. Local Development

### 17.1 Backend setup

From:

```text
C:\Users\ad66668\OneDrive - Lumen\Desktop\NP-BACKEND\ent-mcp-hub-tool
```

Create/activate the shared virtual environment and install the root and Network Planning dependencies:

```powershell
..\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r networkplanning\requirements.txt
```

Start the combined backend:

```powershell
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Health/metadata checks:

```text
GET http://localhost:8000/networkplanning/
GET http://localhost:8000/networkplanning/planners
```

A successful process start does not prove SQL availability. The first Network Planning request requires ODBC, SQL Server network access, Azure identity, and Key Vault permissions.

### 17.2 Frontend setup

From:

```text
C:\Users\ad66668\OneDrive - Lumen\Desktop\NP-FRONTEND\ent-mcp-hub-ui
```

```powershell
npm install
npm run dev
```

Set the development API URL:

```text
NEXT_PUBLIC_NETWORK_PLANNING_API_URL=http://localhost:8000/networkplanning/
```

The frontend route is:

```text
http://localhost:3000/network-planning
```

Other available commands:

```powershell
npm run start:local
npm run build:dev
npm run build
npm start
npm test
npm run lint
npm run test:e2e
npm run test:e2e:ci
```

### 17.3 Debugging order

When the dashboard is blank or shows backend-offline:

1. Check the backend process and `GET /networkplanning/`.
2. Check `GET /networkplanning/planners`.
3. Confirm Azure identity can read Key Vault.
4. Confirm ODBC Driver 17 is installed.
5. Confirm SQL Server access to `awuse2sqlnwp1.ctl.intranet,7114`.
6. Inspect browser Network requests for the exact API URL and CORS errors.
7. Check that the frontend environment variable has no duplicated `/networkplanning` segment.
8. Check the backend logs for the raw SQL/connection exception.

---

## 18. Testing and Validation

### 18.1 Backend

There are currently no dedicated Network Planning test files under the backend `tests` tree. The repository's generic pytest configuration targets the generic MCP server tests.

Useful checks that do not require SQL Server:

```powershell
python -m py_compile networkplanning\src\utils\data_service.py
python -m compileall -q networkplanning
git diff --check
```

The parser behavior for disconnect trends should be tested with synthetic rows covering:

- Older snapshot with a larger opportunity.
- Latest snapshot with a smaller opportunity.
- Duplicate report rows on the same date.
- `Multiple` TGCLLI fallback.
- No report snapshots.

### 18.2 Frontend

The Network Planning frontend has a minimal Jest smoke test at:

```text
src/modules/network-planning/pages/__tests__/page.test.tsx
```

It mocks Recharts and fetch and verifies that the executive view renders. Global Jest coverage excludes the Network Planning module. No dedicated Playwright suite currently covers the Network Planning dashboard.

Important missing frontend test coverage:

- API response normalization.
- Planner aggregation.
- Blocking/disconnect filter classification.
- Pagination.
- Forecast calculations.
- Trend rendering and weekend exclusion.
- AI insight handling.
- Disconnect current-vs-historical savings semantics.
- Authorization behavior.

### 18.3 Live validation

A full live validation needs all of the following:

- SQL Server network access.
- ODBC Driver 17.
- Azure Key Vault permissions.
- Valid database secrets.
- A valid ZCLLI/TGCLLI sample.
- Frontend origin allowed by backend CORS.

Do not treat a compile-only pass as proof that the report values are available or correct in SQL Server.

---

## 19. Known Limitations and Technical Debt

1. Production configuration currently disables Network Planning.
2. The checked-in SQLite database is empty and not initialized at application startup.
3. The active API bypasses the ORM models, legacy rules engine, legacy trend engine, scheduler, and notification persistence.
4. The scheduler is not started by the FastAPI lifespan.
5. Notification code depends on missing legacy data-service functions and fields.
6. Legacy trend code depends on missing `get_master_data()` and `get_trend_history()` functions.
7. The frontend Add Note flow does not persist notes to a backend endpoint.
8. The API metadata endpoint omits implemented `/disconnect/summary` and `/ai/insight` routes.
9. API descriptions and SQL windows disagree in places: blocking report 30 days, blocking trend 180 days, disconnect report 8 days, while some comments say two weeks/four weeks.
10. Blocking summary `total_blocking_points` counts computed `AUGMENT` labels rather than the raw SQL blocking-points field.
11. Several SQL queries hard-code `CTL FGD` rather than using configured `NETWORK`.
12. Unexpected API errors expose raw exception text.
13. Databricks token retrieval happens during module import.
14. The frontend dashboard is a large monolithic client component with many `any`-typed API shapes.
15. The frontend does not use the existing React Query provider for Network Planning calls.
16. The configured frontend production URL points to a non-production backend hostname and must be reviewed before release.
17. Direct browser API calls have no Network Planning-specific bearer token.
18. Network Planning has little automated behavior coverage on both backend and frontend.

---

## 20. Change Guidance

### Change a current report field

1. Confirm the source column in `BlockingReport` or `DiscoReport`.
2. Update the appropriate SQL file.
3. Update conversion/default logic in `data_service.py`.
4. Update the frontend response shape and display if required.
5. Validate with a known planner/ZCLLI/TGCLLI sample.

### Change blocking labels

Change the active label logic in `data_service.py`, not the unused legacy `rules_engine.py`. Preserve explicit priority ordering and add tests for competing conditions.

### Change disconnect values

Keep current planner values and historical trend values separate. The planner uses the newest report snapshot. The trend chart may show historical values, but summary fields must use the latest available snapshot unless the UI explicitly labels a value as a historical peak.

### Change trend queries

Check SQL cardinality before changing the parser. A daily traffic row must not be multiplied by multiple report rows for the same ZCLLI/date. Keep query parameters synchronized with the `cursor.execute()` call in `get_trend_data()`.

### Change frontend behavior

The main implementation is in `src/modules/network-planning/pages/page.tsx` in the separate frontend repository. Before changing a display:

1. Identify whether the value is backend-authoritative or presentation-only.
2. Inspect the API response in browser developer tools.
3. Avoid duplicating business rules in the frontend when the backend already returns a classification.
4. Add focused tests because the current module test coverage is minimal.

### Add a new API endpoint

1. Add the service function in `networkplanning/src/utils/data_service.py` or a focused utility module.
2. Register the route in `networkplanning/src/tools/api.py`.
3. Add it to the root metadata endpoint.
4. Update CORS/auth expectations if needed.
5. Update the frontend API call and this document.
6. Add a test for the response contract.

---

## Appendix: API Examples

### API metadata

```http
GET http://localhost:8000/networkplanning/
```

### Planner list

```http
GET http://localhost:8000/networkplanning/planners
```

### Blocking dashboard data

```http
GET http://localhost:8000/networkplanning/blocking/summary?planner=Planner%20Name
GET http://localhost:8000/networkplanning/blocking/cards?planner=Planner%20Name
GET http://localhost:8000/networkplanning/blocking/trunks?planner=Planner%20Name
```

### Disconnect dashboard data

```http
GET http://localhost:8000/networkplanning/blocking/disconnect?planner=Planner%20Name
GET http://localhost:8000/networkplanning/disconnect/summary?planner=Planner%20Name
```

### Blocking trend

```http
GET http://localhost:8000/networkplanning/trend?tgclli=TGCLLI&mode=blocking&zclli=ZCLLI
```

### Disconnect trend

```http
GET http://localhost:8000/networkplanning/trend?tgclli=TGCLLI&mode=disconnect&zclli=ZCLLI
```

### AI insight

```http
GET http://localhost:8000/networkplanning/ai/insight?zclli=ZCLLI&mode=blocking
GET http://localhost:8000/networkplanning/ai/insight?zclli=ZCLLI&mode=disconnect
```
