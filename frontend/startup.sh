#!/bin/bash
# Azure App Service custom startup script for Next.js standalone
# This is used as the startup command on Linux App Service

export HOSTNAME="0.0.0.0"
export PORT="${PORT:-8080}"

echo "Starting Next.js standalone server on ${HOSTNAME}:${PORT}"
node .next/standalone/server.js
