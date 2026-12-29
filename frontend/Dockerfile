# ---- Base Node ----
FROM node:20.20.2-alpine AS base
WORKDIR /app

# Install dependencies only when needed
FROM base AS deps
# Check https://github.com/nodejs/docker-node/tree/b4117f9333da4138b03a546ec926ef50a31506c3#nodealpine to understand why libc6-compat might be needed.
RUN apk add --no-cache libc6-compat

# Accept npm authentication as build arguments
ARG NPM_TOKEN
ARG NPM_APP_ID
ARG NPM_APP_KEY

# Copy package files
COPY package*.json ./

# Configure npm authentication for private Nexus registry
RUN if [ -n "$NPM_TOKEN" ]; then \
      echo "//nexusprod.corp.intranet:8443/repository/npm-group/:_authToken=${NPM_TOKEN}" > .npmrc && \
      echo "always-auth=true" >> .npmrc && \
      echo "registry=https://nexusprod.corp.intranet:8443/repository/npm-group/" >> .npmrc && \
      echo "audit=false" >> .npmrc; \
    fi && \
    if [ -n "$NPM_APP_ID" ] && [ -n "$NPM_APP_KEY" ]; then \
      AUTH_B64=$(printf "%s:%s" "$NPM_APP_ID" "$NPM_APP_KEY" | base64 -w0 2>/dev/null || printf "%s:%s" "$NPM_APP_ID" "$NPM_APP_KEY" | base64) && \
      echo "//nexusprod.corp.intranet:8443/repository/npm-group/:_auth=${AUTH_B64}" >> .npmrc; \
    fi

# Install ALL dependencies (including devDependencies needed for build like dotenv-cli)
# Skip postinstall scripts since source code isn't copied yet - we'll build in the builder stage
RUN npm ci --legacy-peer-deps --ignore-scripts

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app

# Copy dependencies from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy application source
COPY . .

# Accept Azure AD / app config as build arguments
ARG NEXT_PUBLIC_AZURE_SSO_CLIENT_ID
ARG NEXT_PUBLIC_AZURE_TENANT_ID
ARG NEXT_PUBLIC_AZURE_AUTHORITY
ARG NEXT_PUBLIC_AZURE_REDIRECT_URI
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID="3380782b-0814-4f5b-ae45-bb946547da94"
ARG NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV="nonprod"

# Set as ENV so Next.js can inline them at build time
ENV NEXT_PUBLIC_AZURE_SSO_CLIENT_ID=$NEXT_PUBLIC_AZURE_SSO_CLIENT_ID
ENV NEXT_PUBLIC_AZURE_TENANT_ID=$NEXT_PUBLIC_AZURE_TENANT_ID
ENV NEXT_PUBLIC_AZURE_AUTHORITY=$NEXT_PUBLIC_AZURE_AUTHORITY
ENV NEXT_PUBLIC_AZURE_REDIRECT_URI=$NEXT_PUBLIC_AZURE_REDIRECT_URI
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID=$NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID
ENV NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV=$NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV

# Preserve module auth settings in the environment files loaded by dotenv-cli.
# The build-argument ENV values above still override their corresponding settings.

# Set environment variable for Next.js standalone build
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

# Accept build command as argument (default to build:dev)
ARG BUILD_COMMAND="build:dev"

# Build the application
RUN npm run ${BUILD_COMMAND}

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Re-declare Azure AD build arguments for runtime
ARG NEXT_PUBLIC_AZURE_SSO_CLIENT_ID
ARG NEXT_PUBLIC_AZURE_TENANT_ID
ARG NEXT_PUBLIC_AZURE_AUTHORITY
ARG NEXT_PUBLIC_AZURE_REDIRECT_URI
ARG NEXT_PUBLIC_API_URL

# Set as environment variables for runtime
ENV NEXT_PUBLIC_AZURE_SSO_CLIENT_ID=$NEXT_PUBLIC_AZURE_SSO_CLIENT_ID
ENV NEXT_PUBLIC_AZURE_TENANT_ID=$NEXT_PUBLIC_AZURE_TENANT_ID
ENV NEXT_PUBLIC_AZURE_AUTHORITY=$NEXT_PUBLIC_AZURE_AUTHORITY
ENV NEXT_PUBLIC_AZURE_REDIRECT_URI=$NEXT_PUBLIC_AZURE_REDIRECT_URI
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

# Create a non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy necessary files from builder
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

# Set correct permissions
RUN chown -R nextjs:nodejs /app

# Switch to non-root user
USER nextjs

# Expose the port the app runs on
EXPOSE 8000

# Set the PORT environment variable
ENV PORT=8000
ENV HOSTNAME="0.0.0.0"

# Start the application
CMD ["node", "server.js"]
