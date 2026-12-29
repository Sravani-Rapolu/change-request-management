# Deployment Guide — Azure App Service (webapp up)

This document describes the steps to deploy the **ent-mcp-hub-ui** Next.js application to Azure App Service using `az webapp up`.

---

## Prerequisites

- [Azure CLI](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli) installed and authenticated (`az login`)
- Node.js >= 18.17.0
- npm installed
- Access to the target Azure subscription

## Azure Target Configuration

| Setting          | Value                              |
|------------------|------------------------------------|
| Resource Group   | `azu-rg-mcp-eo-nonprod-eus2-01`   |
| App Service Plan | `asp-mcp-eo-nonprod-eus2-01`      |
| SKU              | `P1v3`                             |
| Location         | `eastus2`                          |
| Web App Name     | `app-mcp-eo-portal-nonprod-01`    |

These values are stored in `.azure/config`.

---

## Changes Made for App Service Compatibility

### 1. Standalone Output (next.config.ts)

`output` is set to `'standalone'` unconditionally so that `next build` produces a self-contained Node.js server at `.next/standalone/server.js`.

### 2. Static File Copy (scripts/copy-static.mjs)

Next.js standalone output excludes `public/` and `.next/static/`. A `postbuild` script copies them into the standalone directory automatically after every build.

### 3. Start Script (package.json)

The `start` script is set to `node .next/standalone/server.js` instead of `next start`, which is required for standalone mode.

### 4. Node.js Engine Constraint (package.json)

`"engines": { "node": ">=18.17.0" }` ensures Azure App Service (Oryx) picks a compatible Node.js version.

### 5. Custom Startup Script (startup.sh)

A `startup.sh` sets `HOSTNAME=0.0.0.0` and `PORT` so the server binds correctly on the App Service container.

### 6. Removed Vite Leftover (index.html)

The root `index.html` (a Vite artifact) was renamed to `index.html.bak` to prevent Oryx from misdetecting the project as a static site.

---

## Deployment Steps

### Step 1 — Install Dependencies

```bash
npm install
```

### Step 2 — Build the Application

```bash
npm run build
```

This runs `next build` followed by the `postbuild` script that copies static assets into the standalone output.

Verify the build artifacts:

```bash
ls .next/standalone/server.js
ls .next/standalone/public/
ls .next/standalone/.next/static/
```

### Step 3 — Deploy with `az webapp up`

```bash
az webapp up \
  --name app-mcp-eo-portal-nonprod-01 \
  --resource-group azu-rg-mcp-eo-nonprod-eus2-01 \
  --plan asp-mcp-eo-nonprod-eus2-01 \
  --location eastus2 \
  --sku P1v3 \
  --runtime "NODE:20-lts"
```

> On Windows PowerShell, replace `\` with backtick `` ` `` for line continuation:
>
> ```powershell
> az webapp up `
>   --name app-mcp-eo-portal-nonprod-01 `
>   --resource-group azu-rg-mcp-eo-nonprod-eus2-01 `
>   --plan asp-mcp-eo-nonprod-eus2-01 `
>   --location eastus2 `
>   --sku P1v3 `
>   --runtime "NODE:20-lts"
> ```

### Step 4 — Configure the Startup Command

```bash
az webapp config set \
  --resource-group azu-rg-mcp-eo-nonprod-eus2-01 \
  --name app-mcp-eo-portal-nonprod-01 \
  --startup-file "startup.sh"
```

### Step 5 — Set Environment Variables (App Settings)

Set any required environment variables for the application:

```bash
az webapp config appsettings set \
  --resource-group azu-rg-mcp-eo-nonprod-eus2-01 \
  --name app-mcp-eo-portal-nonprod-01 \
  --settings \
    NEXT_PUBLIC_AZURE_SSO_CLIENT_ID="<your-client-id>" \
    NEXT_PUBLIC_AZURE_TENANT_ID="<your-tenant-id>" \
    NEXT_PUBLIC_AZURE_REDIRECT_URI="https://app-mcp-eo-portal-nonprod-01.azurewebsites.net/auth/callback" \
    LANGGRAPH_AGENT_URL="<your-langgraph-agent-url>" \
    DASHBOARD_BACKEND_URL="<your-backend-url>"
```

### Change Management Configuration

Change Management has its own `NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID`. Development
keeps client ID `3380782b-0814-4f5b-ae45-bb946547da94` and the local backend at
`http://localhost:8001/`. Production uses client ID
`57b5376a-45ce-4d8c-9348-3d3ce8dcba21` and backend origin
`https://capp-mcp-eo-prod-eastus2-02.livelyrock-718ab538.eastus2.azurecontainerapps.io`.
The proxy appends `/change-management/...`; do not add `/networkplanning` to this setting.
The production backend origin is inferred from the supplied shared host and needs a smoke test.

The workflow selects Change defaults separately for prod/prod-askops and nonprod environments.
GitHub Environment variables `CHANGE_MANAGEMENT_CLIENT_ID` and
`CHANGE_REQUEST_BACKEND_URL` can override those defaults. The client ID is supplied
at image build time; the backend URL is set on the frontend container at runtime.
For a manual production Docker build, pass
`--build-arg NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID=57b5376a-45ce-4d8c-9348-3d3ce8dcba21`
and `--build-arg NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV=prod`, and configure the runtime
`CHANGE_REQUEST_BACKEND_URL` separately.
Register the production frontend's `/change-auth/callback` as an SPA redirect URI.
Incident Management and Network Planning configuration is unchanged.

Change access is selected by the build-time `NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV`:
`nonprod` permits nonprod Change group claims, and `prod` permits prod
Change group claims. Both also accept the existing Entra app role values `Admin`
and `User` from the configured Change application's ID token; the access gate
checks the token audience before evaluating roles or groups.
Missing or invalid environment values deny Change access. CI selects this
setting from its deployment environment, independently of `NODE_ENV`. Rebuild the
image after changing it. The denial page shows only that environment's groups.
Configure Entra to emit the matching group IDs or environment-scoped role claims,
or assign the environment's groups to the `Admin`/`User` roles in its Enterprise
Application. Group claims are not required when using these app role assignments.
`AppAdmin` and `AppUser` alone do not grant Change access.
The production admin group is `azad.gcoprod.askops-incident-change-mgmt.AppAdmin`
(`62a15816-667a-45d1-97f8-8b604a839897`); the production user group is
`azad.gcoprod.askops-incident-change-mgmt.AppUser`
(`b17d5e0b-d3bb-443e-b67e-55f75a481063`). Assign these groups to `Admin` and
`User`, respectively, when using app roles.
Incident retains its existing access rules.

### GitHub Environment Overrides

For Container App deployments, the workflow does not rely on the checked-in `.env.production` or `.env.development` values. It injects the GitHub Environment value `API_URL` into `NEXT_PUBLIC_API_URL` during the Docker build, so the active branch environment controls the backend URL.

Use these GitHub Environment settings:

| GitHub Environment | Purpose | Required variables |
|-------------------|---------|--------------------|
| `development` | Development branch deploys | `API_URL`, `ACA_CORS_ORIGINS` |
| `nonprod` | Non-production branch deploys | `API_URL`, `ACA_CORS_ORIGINS` |
| `nonprod-askops` | AskOps non-production deploys | `API_URL`, `ACA_CORS_ORIGINS` |
| `prod` | Production deploys | `API_URL`, `ACA_CORS_ORIGINS` |

`API_URL` should point at the backend for that environment. `ACA_CORS_ORIGINS` should be stored as an environment secret and contain the comma-separated list of allowed browser origins for that same environment.

### Step 6 — Restart and Verify

```bash
az webapp restart \
  --resource-group azu-rg-mcp-eo-nonprod-eus2-01 \
  --name app-mcp-eo-portal-nonprod-01
```

Open the app in a browser:

```
https://app-mcp-eo-portal-nonprod-01.azurewebsites.net
```

---

## Troubleshooting

### Check Logs

```bash
az webapp log tail \
  --resource-group azu-rg-mcp-eo-nonprod-eus2-01 \
  --name app-mcp-eo-portal-nonprod-01
```

### Common Issues

| Symptom | Cause | Fix |
|---------|-------|-----|
| App shows default Azure page | Oryx detected static site instead of Node.js | Ensure `index.html` is removed/renamed from root |
| `Cannot find module` on startup | Static files not copied into standalone | Run `npm run build` (includes `postbuild` copy step) |
| Port binding error | Server not listening on `0.0.0.0` | Verify `startup.sh` sets `HOSTNAME=0.0.0.0` |
| 502 Bad Gateway | App crashed on start | Check logs with `az webapp log tail` |
| MSAL redirect loop | Redirect URI mismatch | Set `NEXT_PUBLIC_AZURE_REDIRECT_URI` to match the App Registration |

---

## File Reference

| File | Purpose |
|------|---------|
| `next.config.ts` | Enables standalone output mode |
| `package.json` | Build/start scripts, Node engine constraint |
| `scripts/copy-static.mjs` | Copies public + static assets into standalone dir |
| `startup.sh` | Azure App Service startup command |
| `.azure/config` | Default Azure resource settings for `az webapp up` |
