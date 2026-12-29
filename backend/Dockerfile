FROM python:3.11-slim

# Set working directory
WORKDIR /app

# Base OS deps. Oracle Instant Client needs libaio.so.1; Debian 13+ ships it as libaio1t64 (libaio.so.1t64).
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends curl ca-certificates unzip; \
    if apt-cache show libaio1t64 >/dev/null 2>&1; then \
        apt-get install -y --no-install-recommends libaio1t64; \
        libdir="/usr/lib/$(uname -m)-linux-gnu"; \
        [ -e "$libdir/libaio.so.1" ] || ln -s "$libdir/libaio.so.1t64" "$libdir/libaio.so.1"; \
        ldconfig; \
    else \
        apt-get install -y --no-install-recommends libaio1; \
    fi; \
    rm -rf /var/lib/apt/lists/*

# Microsoft ODBC Driver 18 for pyodbc (Network Planning uses SQL Server), repo matched to the image's Debian major.
# NOTE: do NOT `apt-get purge --auto-remove` here; it strips runtime libs libmsodbcsql-18 dlopens.
RUN set -eux; \
    . /etc/os-release; \
    curl -fsSL "https://packages.microsoft.com/config/debian/${VERSION_ID%%.*}/packages-microsoft-prod.deb" -o /tmp/packages-microsoft-prod.deb; \
    dpkg -i /tmp/packages-microsoft-prod.deb; \
    rm /tmp/packages-microsoft-prod.deb; \
    apt-get update; \
    ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18 unixodbc-dev libgssapi-krb5-2; \
    if ldd /opt/microsoft/msodbcsql18/lib64/libmsodbcsql-18*.so* | grep -i 'not found'; then exit 1; fi; \
    rm -rf /var/lib/apt/lists/*

# Oracle Instant Client Basic Light (thick mode) mounted at /app/instantclient; server.py calls oracledb.init_oracle_client() at import time.
ARG ORACLE_IC_URL=https://download.oracle.com/otn_software/linux/instantclient/2113000/instantclient-basiclite-linux.x64-21.13.0.0.0dbru.zip
RUN set -eux; \
    curl -fsSL "$ORACLE_IC_URL" -o /tmp/instantclient.zip; \
    unzip -q /tmp/instantclient.zip -d /app; \
    mv /app/instantclient_* /app/instantclient; \
    rm /tmp/instantclient.zip; \
    # On Linux the Oracle Client libs must be on the system loader path; lib_dir alone is not enough.
    echo /app/instantclient > /etc/ld.so.conf.d/oracle-instantclient.conf; \
    ldconfig; \
    if ldd /app/instantclient/libclntsh.so | grep -i 'not found'; then exit 1; fi
ENV ORACLE_CLIENT_LIB_DIR=/app/instantclient

# Copy requirements files (root and MCP server) to allow pip to resolve -r includes
COPY requirements.txt .
COPY ent_mcp_server_generic/requirements.txt ./ent_mcp_server_generic/
COPY networkplanning/requirements.txt ./networkplanning/
COPY changemanagement/requirements.txt ./changemanagement/
COPY incidentmanagement/requirements.txt ./incidentmanagement/

# Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy the main application file
COPY main.py .
COPY models/ ./models/
# Copy the MCP server subdirectory (rest of the files, requirements already cached)
COPY ent_mcp_server_generic/ ./ent_mcp_server_generic/

# Copy the networkplanning subdirectory for imports
COPY networkplanning/ ./networkplanning/
COPY changemanagement/ ./changemanagement/
COPY incidentmanagement/ ./incidentmanagement/

# Create a non-root user for security
RUN useradd -m -u 1000 mcpuser && chown -R mcpuser:mcpuser /app
USER mcpuser

# Set environment variables
# APP_ENV will be set by Azure Container Apps via environmentVariables
ENV PYTHONPATH=/app:/app/ent_mcp_server_generic
ENV PYTHONUNBUFFERED=1

# Expose the port (can be overridden with -p flag)
EXPOSE 8000

# Run the main application using uvicorn
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
