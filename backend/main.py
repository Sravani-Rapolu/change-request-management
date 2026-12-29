import importlib
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from ent_mcp_server_generic.src.config.config import ENABLE_ENT_MCP_SERVER, ENABLE_NETWORK_PLANNING, ENABLE_INCIDENT_MANAGEMENT, ENABLE_CHANGE_MANAGEMENT

ROOT = Path(__file__).resolve().parent
MCP_ROOT = ROOT / "ent_mcp_server_generic"
NETWORK_PLANNING_SRC = ROOT / "networkplanning" / "src"
CHANGE_MANAGEMENT_SRC = ROOT / "changemanagement" / "src"
INCIDENT_MANAGEMENT_SRC = ROOT / "incidentmanagement" / "src"

if str(MCP_ROOT) not in sys.path:
    sys.path.insert(0, str(MCP_ROOT))


def _load_network_planning_router():
    """Load Network Planning under its own package name to avoid the MCP src package."""
    import importlib.util

    package_name = "network_planning"
    package_init = NETWORK_PLANNING_SRC / "__init__.py"
    package_spec = importlib.util.spec_from_file_location(
        package_name,
        package_init,
        submodule_search_locations=[str(NETWORK_PLANNING_SRC)],
    )
    if package_spec is None or package_spec.loader is None:
        raise ImportError("Unable to load the Network Planning package")

    package = importlib.util.module_from_spec(package_spec)
    sys.modules[package_name] = package
    package_spec.loader.exec_module(package)
    return importlib.import_module("network_planning.tools.api").router


def _load_change_management_app():
    """Load Change Management under its own package name to avoid the MCP src package."""
    import importlib.util

    package_name = "change_management"
    package_init = CHANGE_MANAGEMENT_SRC / "__init__.py"
    package_spec = importlib.util.spec_from_file_location(
        package_name,
        package_init,
        submodule_search_locations=[str(CHANGE_MANAGEMENT_SRC)],
    )
    if package_spec is None or package_spec.loader is None:
        raise ImportError("Unable to load the Change Management package")

    package = importlib.util.module_from_spec(package_spec)
    sys.modules[package_name] = package
    package_spec.loader.exec_module(package)
    return importlib.import_module("change_management.api").router


def _load_incident_management_router():
    """Load Incident Management under its own package name to avoid the MCP src package."""
    import importlib.util

    package_name = "incident_management"
    package_init = INCIDENT_MANAGEMENT_SRC / "__init__.py"
    package_spec = importlib.util.spec_from_file_location(
        package_name,
        package_init,
        submodule_search_locations=[str(INCIDENT_MANAGEMENT_SRC)],
    )
    if package_spec is None or package_spec.loader is None:
        raise ImportError("Unable to load the Incident Management package")

    package = importlib.util.module_from_spec(package_spec)
    sys.modules[package_name] = package
    package_spec.loader.exec_module(package)
    incident_api = importlib.import_module("incident_management.api")

    # api.py exposes its main router and the feedback router separately (it wires
    # both into its own standalone FastAPI app). Combine them here so the hub
    # picks up /incident-management/feedback and /feedback-log too.
    combined_router = APIRouter()
    combined_router.include_router(incident_api.router)
    combined_router.include_router(incident_api.ipcenter_router)
    combined_router.include_router(incident_api.feedback_router)

    return combined_router


def _load_mcp_app():
    """Import the MCP server module (registers tools + routes) and return its ASGI app."""
    from ent_mcp_server_generic.src.server import fastmcp_http_app  # noqa: WPS433 (import after path setup)

    return fastmcp_http_app


# The MCP server manages a streamable-HTTP session manager that must be started
# via the ASGI lifespan. It is imported first so failures surface immediately.
_mcp_app = _load_mcp_app()

@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Incident management's embedding/classification models are never eager-loaded here:
    # similar-case retrieval and source classification run on Databricks Vector Search, so
    # no transformer model needs to live in this shared hub process. (Local-only opt-in via
    # incidentmanagement.src.models.initialize_models() remains available for direct use in
    # a standalone dev run of incidentmanagement, but the hub no longer wires it up.)

    # Delegate to the MCP app's lifespan so its session manager is initialized.
    async with _mcp_app.lifespan(_app):
        yield


app = FastAPI(
    title="ENT MCP Hub",
    description="Hosts the ENT DISCO MCP server.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://capp-mcp-eo-non-prod-eastus2-04.blacktree-7d03e2a6.eastus2.azurecontainerapps.io"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if ENABLE_NETWORK_PLANNING:
    network_planning_router = _load_network_planning_router()
    app.include_router(network_planning_router)

if ENABLE_CHANGE_MANAGEMENT:
    change_management_router = _load_change_management_app()
    app.include_router(change_management_router)

if ENABLE_INCIDENT_MANAGEMENT:
    incident_management_router = _load_incident_management_router()
    app.include_router(incident_management_router)

if ENABLE_ENT_MCP_SERVER:
    # Mount the MCP server last at root so its routes (/mcp, /ent-mcp-docs, /health, ...) apply
    # to any path not already handled by a more specific mount above.
    app.mount("/", _mcp_app)
