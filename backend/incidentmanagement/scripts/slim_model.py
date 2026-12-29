"""Write a slim copy of a trained workflow model bundle.

Keeps only what the API needs at runtime (the classifier pipeline plus the column/label
metadata) and drops the local retrieval corpus, embeddings and FAISS index, since similar-case
retrieval now runs on Databricks Vector Search. Reading the original bundle needs faiss
installed; the slim output does not.

Usage (from incidentmanagement/):
    python scripts/slim_model.py --input ../models/workflow_model.joblib --output ../models/workflow_model.slim.joblib
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import joblib
import numpy as np

KEEP_KEYS = ("model", "text_columns", "target_column", "reference_labels")
VERIFY_SAMPLE_SIZE = 1000


def slim_bundle(bundle: dict) -> dict:
    missing = [key for key in ("model", "text_columns") if key not in bundle]
    if missing:
        raise ValueError(f"Bundle is missing required keys: {missing}")
    return {key: bundle[key] for key in KEEP_KEYS if key in bundle}


def verify(original: dict, slim: dict) -> int:
    """Check the slim bundle's classifier predicts identically to the original on real corpus texts."""
    texts = original.get("reference_texts") or []
    if not texts:
        print("No reference_texts in the original bundle; skipping prediction comparison.")
        return 0
    step = max(1, len(texts) // VERIFY_SAMPLE_SIZE)
    sample = texts[::step][:VERIFY_SAMPLE_SIZE]
    expected = original["model"].predict_proba(sample)
    actual = slim["model"].predict_proba(sample)
    if list(original["model"].classes_) != list(slim["model"].classes_) or not np.array_equal(expected, actual):
        print("MISMATCH: slim model predictions differ from the original.", file=sys.stderr)
        return 1
    print(f"Verified: identical class order and probabilities on {len(sample)} sample texts.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input", required=True, type=Path, help="Existing workflow_model.joblib")
    parser.add_argument("--output", required=True, type=Path, help="Where to write the slim bundle")
    args = parser.parse_args()

    if args.input.resolve() == args.output.resolve():
        parser.error("--output must differ from --input")

    original = joblib.load(args.input)
    slim = slim_bundle(original)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(slim, args.output)

    before = args.input.stat().st_size / 1e6
    after = args.output.stat().st_size / 1e6
    print(f"Kept keys: {list(slim)}")
    print(f"Size: {before:.1f} MB -> {after:.1f} MB")

    # Reload from disk so the comparison covers exactly what the API will load.
    return verify(original, joblib.load(args.output))


if __name__ == "__main__":
    raise SystemExit(main())
