"""Configuration and constants for the IPCentre MOP RAG pipeline.

Mirrors ``src/config.py`` but points at the docx-based historical MOPs in
``data_ipcentre_mops/`` instead of the CSV-based dataset used by ``src/``.
"""

import os
from pathlib import Path

from changemanagement.src.config import (
    DATABRICKS_BASE_URL,
    DATABRICKS_HOST,
    DATABRICKS_TOKEN,
    LLM_MODEL,
)

BASE_DIR = Path(__file__).resolve().parent.parent
RAW_DOCX_DIR = Path(os.getenv("IPCENTRE_MOP_DIR", str(BASE_DIR / "data_ipcentre_mops")))
MODELS_DIR = BASE_DIR / "models" / "ipcentre_rag"
OUTPUT_DIR = BASE_DIR / "outputs" / "ipcentre_rag"
LOCAL_EMBED_MODEL_DIR = BASE_DIR / "models" / "all-MiniLM-L6-v2"

MODELS_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

STRUCTURED_MOPS_JSON = MODELS_DIR / "ipcentre_mops_structured.json"
MOP_EMBEDDINGS_CACHE = MODELS_DIR / "ipcentre_mop_embeddings.pkl"
FAISS_INDEX_PATH = MODELS_DIR / "ipcentre_mop_faiss.index"
METADATA_PATH = MODELS_DIR / "ipcentre_mop_metadata.pkl"
GENERATED_MOP_DOCX = OUTPUT_DIR / "Generated_MOP.docx"

EMBED_MODEL_NAME = str(LOCAL_EMBED_MODEL_DIR)
# Step 3/4 tuning knobs (per ipcentre mops.docx pipeline design).
TOP_K_MOPS = 5
TOP_N_PER_SECTION = 3
MAX_CONTEXT_CHARS = 10000

# Section headings as they literally appear in the historical MOP docx files
# (matched against Heading-styled paragraph text, case-insensitive).
SECTION_HEADING_PATTERNS = {
    "prechecks": r"pre[-\s]?requisite|pre[-\s]?check",
    "implementation": r"implementation",
    "communication": r"communication",
    "backout": r"contingency|back[-\s]?out",
    "validation": r"test|validation",
}

RISK_ASSESSMENT_MARKER = r"change risk assessment|risk assessment"

REQUIRED_SECTIONS = [
    "change_description",
    "risk_assessment",
    "prechecks",
    "implementation",
    "backout",
    "validation",
]

# Keywords used to infer a MOP's change type from its title/filename (Step 3 classification).
CHANGE_TYPE_KEYWORDS = {
    "software_upgrade": r"upgrade|update",
    "device_reboot": r"reboot|restart|power off|failover",
    "commissioning": r"commission|build|create|deploy|migrate",
    "decommissioning": r"decom|unrack|relocation|relocate",
    "configuration_cleanup": r"cleanup|remove|disable|modify|reconfigure",
    "replacement": r"replace|renew|upgrade path",
}
