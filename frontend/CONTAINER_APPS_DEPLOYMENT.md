# Azure Container Apps Deployment Guide

## Overview
This document provides instructions for deploying the ent-mcp-hub-ui application to Azure Container Apps.

## Prerequisites
- Azure CLI installed
- Access to Azure Container Registry: `azuacrmcpeononprod01.azurecr.io`
- Appropriate Azure permissions for Container Apps deployment

## Azure Resources

### Container Registry
- **ACR Name**: `azuacrmcpeononprod01`
- **ACR Login Server**: `azuacrmcpeononprod01.azurecr.io`

### Container App Environment
- **Environment Name**: `capp-env-ai-mcp-eo-nonprod-01`
- **Shared for all Container Apps**

### Container App
- **App Name**: `capp-mcp-eo-non-prod-eastus2-01`
- **Repository**: https://github.com/CenturyLink/ent-mcp-hub-ui.git

## Manual Deployment Steps

### 1. Build Docker Image
```bash
docker build -t ent-mcp-hub-ui .
```

The default `build:dev` command loads `.env.development` for non-production,
including `nonprod-askops`. For `prod` and `prod-askops`, pass
`--build-arg BUILD_COMMAND=build:prod` to load `.env.production`.

Preserve the module authentication configuration files in
`src/modules/*/config/`; the Order Entry and Network Planning config routes read
them at runtime to select the client and access claims for the request origin.
Order Entry uses `/order-entry-auth/callback` for its redirect URI. Register
that callback for each allowed origin in the selected Entra application.

The configured Order Entry client IDs currently match the AskOps client IDs.
Using separate MSAL configuration and callback logic does not create a separate
Entra application; use dedicated Order Entry app-registration IDs if app-level
isolation is required.

Like Network Planning, Order Entry accepts explicit `user` or `admin` roles
from an ID token issued to its configured client, or a configured access claim
in the token's roles/groups. A portal-level default role is not used to grant
Order Entry access. MyAccess package names are not necessarily token claim values;
confirm the app-role values or group IDs emitted by Entra when troubleshooting
an access denial.

After correcting build configuration, rebuild and deploy a new image. Public
environment values are embedded into the browser bundle at build time; updating
Container App runtime settings or restarting the existing revision cannot fix
them. After deployment, sign out and sign in again to Order Entry.

Inventory sign-in started from AskInventory returns to the originating `/home`
or `/askops` page, where the dashboard remains gated by Inventory permissions.
Opening an Inventory URL directly continues to return to that Inventory route
after sign-in. Both entry points use `/inventory-auth/callback`.
The denial screen shows `DLHEO-NONPROD-DemarcUser` /
`DLHEO-NONPROD-InventoryUser` and their `azad.dlheononprod.*` aliases for
`NEXT_PUBLIC_INVENTORY_ACCESS_ENV=nonprod`. Set it to `prod` to display the
corresponding `DLHEO-PROD-*` names and `azad.dlheoprod.*` aliases. This
build-time setting changes display labels only; token authorization is unchanged.
Inventory SSO reads `NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID` from the selected
environment file: development uses `c386baca-78dd-4390-bd54-7ef4695e5361`
and production uses `ce9f9c06-6c16-4603-ac63-e05eeef84aef`. Both AskInventory
and standalone Inventory use this client, including token audience checks.
Register `/inventory-auth/callback` for each frontend origin on its respective
Entra application. Rebuild with `build:dev` or `build:prod` after changing the
client ID; restarting an existing image does not change the browser configuration.

### 2. Run Locally (Optional)
```bash
docker run -p 8000:8000 ent-mcp-hub-ui
```
Visit http://localhost:8000 to verify the application works locally.

### 3. Login to Azure Container Registry
```bash
az acr login --name azuacrmcpeononprod01
```

### 4. Tag Image for ACR
```bash
docker tag ent-mcp-hub-ui azuacrmcpeononprod01.azurecr.io/ent-mcp-hub-ui:latest
docker tag ent-mcp-hub-ui azuacrmcpeononprod01.azurecr.io/ent-mcp-hub-ui:<version>
```

### 5. Push Image to ACR
```bash
docker push azuacrmcpeononprod01.azurecr.io/ent-mcp-hub-ui:latest
docker push azuacrmcpeononprod01.azurecr.io/ent-mcp-hub-ui:<version>
```

### 6. Deploy to Azure Container App
```bash
az containerapp update \
  --name capp-mcp-eo-non-prod-eastus2-01 \
  --resource-group <YOUR_RESOURCE_GROUP> \
  --image azuacrmcpeononprod01.azurecr.io/ent-mcp-hub-ui:latest
```

## CORS Configuration

### Understanding CORS in Container Apps vs App Services

**Important Difference:**
- Azure App Services have built-in CORS configuration via `az webapp cors`
- Azure Container Apps do NOT have built-in CORS configuration
- CORS must be handled at the application level in Container Apps

### Option 1: Configure CORS in Next.js (Recommended)

Add CORS headers in your Next.js application using middleware or API routes.

#### Create or update `middleware.ts`:
```typescript
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export function middleware(request: NextRequest) {
  const response = NextResponse.next()

  // Get allowed origins from environment variable or use defaults
  const allowedOrigins = process.env.CORS_ORIGINS?.split(',') || [
    'https://app-mcp-eo-admin-nonprod-01.azurewebsites.net',
    'https://app-mcp-eo-api-nonprod-01.azurewebsites.net',
    'https://api-test1.test.intranet',
    'https://api-test2.test.intranet',
    'https://api-test3.test.intranet',
    'https://api-test4.test.intranet',
    'https://capp-mcp-eo-non-prod-eastus2-02.blacktree-7d03e2a6.eastus2.azurecontainerapps.io',
    'https://capp-mcp-eo-non-prod-eastus2-03.blacktree-7d03e2a6.eastus2.azurecontainerapps.io',
    'http://localhost:3001'
  ]

  const origin = request.headers.get('origin')
  
  if (origin && allowedOrigins.includes(origin)) {
    response.headers.set('Access-Control-Allow-Origin', origin)
  }

  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  response.headers.set('Access-Control-Max-Age', '86400')
  response.headers.set('Access-Control-Allow-Credentials', 'true')

  // Handle preflight requests
  if (request.method === 'OPTIONS') {
    return new NextResponse(null, { status: 200, headers: response.headers })
  }

  return response
}

export const config = {
  matcher: '/api/:path*',
}
```

#### For API routes, add CORS headers:
```typescript
// src/app/api/[route]/route.ts
export async function GET(request: Request) {
  const allowedOrigins = process.env.CORS_ORIGINS?.split(',') || []
  const origin = request.headers.get('origin')
  
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  }
  
  if (origin && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Credentials'] = 'true'
  }
  
  // Your API logic here
  return new Response(JSON.stringify(data), { headers })
}
```

### Option 2: Set CORS via Environment Variables

The CI/CD pipeline sets CORS_ORIGINS as an environment variable in the Container App:

```bash
az containerapp update \
  --name capp-mcp-eo-non-prod-eastus2-01 \
  --resource-group <YOUR_RESOURCE_GROUP> \
  --set-env-vars \
    CORS_ORIGINS="https://app-mcp-eo-admin-nonprod-01.azurewebsites.net,https://app-mcp-eo-api-nonprod-01.azurewebsites.net,https://api-test1.test.intranet,https://api-test2.test.intranet,https://api-test3.test.intranet,https://api-test4.test.intranet,https://capp-mcp-eo-non-prod-eastus2-02.blacktree-7d03e2a6.eastus2.azurecontainerapps.io,https://capp-mcp-eo-non-prod-eastus2-03.blacktree-7d03e2a6.eastus2.azurecontainerapps.io,http://localhost:3001"
```

Your application code should read this environment variable.

### Current CORS Origins
The following origins are configured:
- `https://app-mcp-eo-admin-nonprod-01.azurewebsites.net`
- `https://app-mcp-eo-api-nonprod-01.azurewebsites.net`
- `https://api-test1.test.intranet`
- `https://api-test2.test.intranet`
- `https://api-test3.test.intranet`
- `https://api-test4.test.intranet`
- `https://capp-mcp-eo-non-prod-eastus2-02.blacktree-7d03e2a6.eastus2.azurecontainerapps.io`
- `https://capp-mcp-eo-non-prod-eastus2-03.blacktree-7d03e2a6.eastus2.azurecontainerapps.io`
- `http://localhost:3001` (for local development)

### Adding New CORS Origins

To add new origins, update either:
1. The CORS_ORIGINS environment variable in the Container App
2. The `deploy-container-app` job in `.github/workflows/cicd.yml`

## CI/CD Pipeline

The GitHub Actions workflow automatically:
1. Builds the Docker image
2. Pushes to Azure Container Registry
3. Deploys to Azure Container App
4. Configures CORS environment variables

To deploy, simply push to the appropriate branch or trigger the workflow manually.

## Environment Variables

Key environment variables that should be configured in Azure Container App:

```bash
# CORS Configuration
CORS_ORIGINS=https://app-mcp-eo-admin-nonprod-01.azurewebsites.net,https://app-mcp-eo-api-nonprod-01.azurewebsites.net

# Next.js Configuration
NODE_ENV=production
PORT=8000

# Add other application-specific environment variables
```

## Scaling Configuration

The current configuration in the CI/CD pipeline:
- **CPU**: 1.0 cores
- **Memory**: 2Gi
- **Min Replicas**: 1
- **Max Replicas**: 3

Adjust these values in the `deploy-container-app` job in `.github/workflows/cicd.yml` as needed.

## Troubleshooting

### Container App Not Starting
```bash
# Check logs
az containerapp logs show \
  --name capp-mcp-eo-non-prod-eastus2-01 \
  --resource-group <YOUR_RESOURCE_GROUP> \
  --follow

# Check revision status
az containerapp revision list \
  --name capp-mcp-eo-non-prod-eastus2-01 \
  --resource-group <YOUR_RESOURCE_GROUP>
```

### CORS Issues
1. Verify CORS environment variable is set correctly
2. Check application middleware is reading the environment variable
3. Test CORS using browser developer tools
4. Verify the origin header in the request matches one of the allowed origins

### Image Pull Errors
```bash
# Verify ACR access
az acr login --name azuacrmcpeononprod01

# Check if image exists
az acr repository show \
  --name azuacrmcpeononprod01 \
  --repository ent-mcp-hub-ui
```

## Useful Commands

### View Container App Details
```bash
az containerapp show \
  --name capp-mcp-eo-non-prod-eastus2-01 \
  --resource-group <YOUR_RESOURCE_GROUP>
```

### List Revisions
```bash
az containerapp revision list \
  --name capp-mcp-eo-non-prod-eastus2-01 \
  --resource-group <YOUR_RESOURCE_GROUP>
```

### View Environment Variables
```bash
az containerapp show \
  --name capp-mcp-eo-non-prod-eastus2-01 \
  --resource-group <YOUR_RESOURCE_GROUP> \
  --query 'properties.template.containers[0].env'
```

### Restart Container App
```bash
az containerapp revision restart \
  --name capp-mcp-eo-non-prod-eastus2-01 \
  --resource-group <YOUR_RESOURCE_GROUP> \
  --revision <revision-name>
```

## Next Steps

1. **Implement CORS Middleware**: Add the CORS middleware to your Next.js application (see Option 1 above)
2. **Test CORS**: Verify CORS headers are working correctly from allowed origins
3. **Update Environment Variables**: Add any additional environment variables needed by your application
4. **Configure Monitoring**: Set up Application Insights or Azure Monitor for the Container App
5. **Setup Alerts**: Configure alerts for Container App health and performance

## References
- [Azure Container Apps Documentation](https://learn.microsoft.com/en-us/azure/container-apps/)
- [Next.js Middleware Documentation](https://nextjs.org/docs/app/building-your-application/routing/middleware)
- [Azure Container Registry Documentation](https://learn.microsoft.com/en-us/azure/container-registry/)
