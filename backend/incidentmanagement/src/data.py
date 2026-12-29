from __future__ import annotations

import re
from pathlib import Path
from dataclasses import dataclass
from typing import List, Tuple

import pandas as pd


@dataclass
class DatasetConfig:
    text_columns: List[str]
    target_column: str


_WS_RE = re.compile(r"\s+")
_NON_WORD_RE = re.compile(r"[^a-z0-9\s]+")

# Scrubs structured name/email leakage (forwarded emails, worklog notes) before text is
# stored in the training corpus, embeddings, or raw retrieved-case records. This cannot
# catch free-prose name mentions (e.g. "Hi Mahesh, ..."); that would require NER, not regex.
_JSON_EMAIL_ARRAY_RE = re.compile(r'"(?:to|cc|bcc)"\s*:\s*\[[^\]]*\]', re.IGNORECASE)
_EMAIL_HEADER_RE = re.compile(
    r"\b(?:from|to|cc|bcc)\s*:\s*(?:[^<>;]*<[^<>]+>\s*;?\s*)+",
    re.IGNORECASE,
)
_EMAIL_HEADER_LIST_RE = re.compile(
    r"\b(?:from|to|cc|bcc)\s*:\s*.{0,300}?(?=\b(?:from|to|cc|bcc|sent|subject)\s*:|$)",
    re.IGNORECASE | re.DOTALL,
)
_BARE_EMAIL_RE = re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")


def strip_contact_headers(value: str) -> str:
    """Remove email header blocks (From:/To:/Cc:/Bcc:, bracketed or bare) and JSON email
    arrays from free text. Order matters: most-structured patterns first."""
    text = str(value)
    text = _JSON_EMAIL_ARRAY_RE.sub(" ", text)
    text = _EMAIL_HEADER_RE.sub(" ", text)
    text = _EMAIL_HEADER_LIST_RE.sub(" ", text)
    text = _BARE_EMAIL_RE.sub(" ", text)
    return text


def clean_text(value: str) -> str:
    text = strip_contact_headers(value).lower()
    text = _NON_WORD_RE.sub(" ", text)
    text = _WS_RE.sub(" ", text).strip()
    return text


def _read_csv_with_fallbacks(file_path: str) -> pd.DataFrame:
    read_attempts = [
        {"sep": ","},
        {"sep": "|"},
        {"sep": ";"},
        {"sep": "\t"},
        {"sep": None, "engine": "python"},
    ]

    last_error: Exception | None = None
    for options in read_attempts:
        try:
            df = pd.read_csv(file_path, on_bad_lines="skip", **options)
        except TypeError:
            # Older parser combinations may reject on_bad_lines for auto-detect mode.
            try:
                df = pd.read_csv(file_path, **options)
            except Exception as exc:
                last_error = exc
                continue
        except Exception as exc:
            last_error = exc
            continue

        if len(df.columns) > 1:
            return df

    if last_error is not None:
        raise last_error
    return pd.read_csv(file_path)


def load_tickets_file(file_path: str) -> pd.DataFrame:
    suffix = Path(file_path).suffix.lower()

    if suffix in {".xls", ".xlsx"}:
        df = pd.read_excel(file_path)
    else:
        df = _read_csv_with_fallbacks(file_path)

    if df.empty:
        raise ValueError("Input CSV is empty.")
    return df


def load_tickets_csv(file_path: str) -> pd.DataFrame:
    return load_tickets_file(file_path)


def group_by_incident(
    df: pd.DataFrame,
    text_columns: List[str],
    target_column: str,
    incident_column: str = "Incident_Number",
    metadata_columns: List[str] | None = None,
) -> pd.DataFrame:
    """Aggregate multiple work-log rows into one row per incident.

    Text columns are concatenated (deduplicated), metadata columns take the
    first non-empty value, and the target label uses the most-frequent value
    within each incident group.
    """
    if incident_column not in df.columns:
        return df

    if metadata_columns is None:
        metadata_columns = []

    available_text = [c for c in text_columns if c in df.columns]
    available_meta = [c for c in metadata_columns if c in df.columns and c != target_column]

    def _agg_group(group: pd.DataFrame) -> dict:
        row: dict = {}

        # Concatenate unique text fragments per column.
        for col in available_text:
            parts = group[col].fillna("").astype(str).str.strip()
            unique_parts = list(dict.fromkeys(p for p in parts if p))
            row[col] = " ".join(unique_parts)

        # Target: most-frequent value in the group.
        labels = group[target_column].fillna("").astype(str).str.strip()
        labels = labels[labels != ""]
        row[target_column] = labels.mode().iloc[0] if len(labels) else ""

        # Metadata: first non-empty value.
        for col in available_meta:
            vals = group[col].fillna("").astype(str).str.strip()
            non_empty = vals[vals != ""]
            row[col] = non_empty.iloc[0] if len(non_empty) else ""

        # Carry forward any remaining columns from the first row so that
        # reference_records stay complete.
        for col in group.columns:
            if col not in row:
                row[col] = group[col].iloc[0]

        return row

    grouped_rows = []
    for incident_key, group in df.groupby(incident_column, sort=False):
        row = _agg_group(group)
        row[incident_column] = incident_key
        grouped_rows.append(row)

    return pd.DataFrame(grouped_rows)


def build_training_frame(
    df: pd.DataFrame,
    config: DatasetConfig,
    metadata_columns: List[str] | None = None,
) -> Tuple[pd.Series, pd.Series]:
    missing_cols = [c for c in config.text_columns + [config.target_column] if c not in df.columns]
    if missing_cols:
        raise ValueError(f"Missing required columns: {missing_cols}")

    # Prepend metadata values to the text so embeddings capture CI / company.
    meta_cols = [c for c in (metadata_columns or []) if c in df.columns]
    meta_prefix = (
        df[meta_cols].fillna("").astype(str).agg(" ".join, axis=1)
        if meta_cols
        else pd.Series("", index=df.index)
    )

    text_body = df[config.text_columns].fillna("").astype(str).agg(" ".join, axis=1)
    text = (meta_prefix + " " + text_body).map(clean_text)
    y = df[config.target_column].fillna("").astype(str)

    valid_mask = (text.str.strip() != "") & (y.str.strip() != "")
    if valid_mask.sum() < 1:
        raise ValueError("No valid rows after filtering empty text/labels.")

    return text[valid_mask], y[valid_mask]
