ent-mcp-hub-tool

# MCP Server Documentation - Green Disconnect Order Persona

For Green Disconnect Order MCP server details (tool hosting model, routes, setup, Docker, and troubleshooting), see:

- [ent_mcp_server_generic/README.md](ent_mcp_server_generic/README.md)

# Tool Builder

A lightweight framework for building, running, and orchestrating automation tools and workflows. It provides a simple CLI, modular plugins, optional Azure Cosmos DB persistence, and local-first development patterns.

## Key Features
- Simple CLI to scaffold, run, list, and inspect tools
- Pluggable architecture for adding custom tools and pipelines
- Optional state and configuration persistence in Azure Cosmos DB
- Local-first development with .env configuration and Cosmos DB Emulator support
- Structured logging and diagnostics for troubleshooting

## Prerequisites
- Python 3.10 or later
- Git
- Optional: Azure subscription and a Cosmos DB account (SQL API) or the Cosmos DB Emulator
- Optional: VS Code with the “Azure Cosmos DB” extension (ms-azuretools.vscode-cosmosdb)

## Quick Start
1) Clone the repository
```
git clone <your-repo-url>
```

2) Create and activate a virtual environment
```
python -m venv .venv
# Windows
.venv\\Scripts\\activate
# macOS/Linux
source .venv/bin/activate
```

3) Install dependencies
- If a requirements.txt exists:
```
pip install -r requirements.txt
```
- Or if a pyproject.toml / setup.cfg is present for editable installs:
```
pip install -e .
```

4) Configure environment
- Copy .env.example to .env (if present) or create a .env file with the variables in the Configuration section below.

5) Run the application
```
streamlit run app.py
```
