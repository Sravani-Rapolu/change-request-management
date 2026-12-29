from __future__ import annotations

import argparse
from pathlib import Path

import joblib
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split

from .config import DEFAULT_MODEL_PATH
from .data import DatasetConfig, build_training_frame, group_by_incident, load_tickets_file, strip_contact_headers
from .embeddings import build_faiss_index, compute_embeddings
from .model import build_pipeline, build_single_class_pipeline


def top_k_accuracy(model, X_test, y_test, k: int) -> float:
    probs = model.predict_proba(X_test)
    classes = model.classes_
    k = min(k, len(classes))

    if k <= 0:
        return 0.0

    top_idx = probs.argsort(axis=1)[:, -k:][:, ::-1]
    matches = 0
    y_true = y_test.to_numpy()

    for i, idx_row in enumerate(top_idx):
        top_labels = classes[idx_row]
        if y_true[i] in top_labels:
            matches += 1

    return matches / len(y_true) if len(y_true) else 0.0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train incident workflow recommender model")
    parser.add_argument("--csv", required=True, help="Path to training CSV or Excel file")
    parser.add_argument(
        "--text-columns",
        default="Short_Description,Detailed_Description,Description,Service_Type,Work_Log_Type",
        help="Comma-separated list of input text columns",
    )
    parser.add_argument(
        "--target-column",
        default="Assigned_Group",
        help="Target label column in CSV",
    )
    parser.add_argument(
        "--output-model",
        default=str(DEFAULT_MODEL_PATH),
        help="Path to save trained model artifact",
    )
    parser.add_argument(
        "--min-class-count",
        type=int,
        default=3,
        help="Drop labels with fewer than this many rows before training",
    )
    parser.add_argument(
        "--topk-metrics",
        default="1,3,5",
        help="Comma-separated K values for top-K accuracy metrics",
    )
    parser.add_argument("--test-size", type=float, default=0.2, help="Test split size")
    parser.add_argument("--random-state", type=int, default=42, help="Random seed")
    parser.add_argument(
        "--metadata-columns",
        default="CI,Company",
        help="Comma-separated metadata columns to prepend to text for richer embeddings",
    )
    parser.add_argument(
        "--incident-column",
        default="Incident_Number",
        help="Column to group work-log rows by incident",
    )
    parser.add_argument(
        "--slim",
        action="store_true",
        help="Save only the classifier and metadata (no reference corpus, embeddings or FAISS index); "
        "similar-case retrieval then relies on Databricks Vector Search",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    text_columns = [c.strip() for c in args.text_columns.split(",") if c.strip()]
    metadata_columns = [c.strip() for c in args.metadata_columns.split(",") if c.strip()]

    df = load_tickets_file(args.csv)

    # Group multiple work-log rows into one row per incident.
    df = group_by_incident(
        df,
        text_columns=text_columns,
        target_column=args.target_column,
        incident_column=args.incident_column,
        metadata_columns=metadata_columns,
    )
    print(f"Grouped into {len(df)} incidents.")

    # Strip embedded email header blocks (From:/To:/Cc:/Bcc:) so names+emails pasted into
    # worklog/description text don't leak into reference_records or the training corpus.
    for col in text_columns:
        if col in df.columns:
            df[col] = df[col].fillna("").astype(str).map(strip_contact_headers)

    X, y = build_training_frame(
        df,
        DatasetConfig(text_columns=text_columns, target_column=args.target_column),
        metadata_columns=metadata_columns,
    )

    if args.min_class_count > 1:
        counts = y.value_counts()
        allowed = set(counts[counts >= args.min_class_count].index)
        keep_mask = y.isin(allowed)
        dropped = int((~keep_mask).sum())
        X = X[keep_mask]
        y = y[keep_mask]
        if dropped:
            print(f"Dropped {dropped} rows from rare labels (< {args.min_class_count} samples).")
        if y.nunique() < 1:
            raise ValueError("No labels remain after rare-class filtering.")

    if y.nunique() > 1:
        label_counts = y.value_counts()
        stratify = y if label_counts.min() >= 2 else None
        X_train, X_test, y_train, y_test = train_test_split(
            X,
            y,
            test_size=args.test_size,
            random_state=args.random_state,
            stratify=stratify,
        )
        pipeline = build_pipeline()
    else:
        print("Only one target class found; training constant baseline classifier.")
        X_train, X_test, y_train, y_test = X, X, y, y
        pipeline = build_single_class_pipeline()

    pipeline.fit(X_train, y_train)

    preds = pipeline.predict(X_test)
    report = classification_report(y_test, preds, zero_division=0)
    print("Classification report:\n")
    print(report)

    metric_ks = [int(k.strip()) for k in args.topk_metrics.split(",") if k.strip().isdigit()]
    if metric_ks:
        print("Top-K accuracy:")
        for k in metric_ks:
            score = top_k_accuracy(pipeline, X_test, y_test, k)
            print(f"  top_{k}: {score:.4f}")

    output_path = Path(args.output_model)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    if args.slim:
        model_bundle = {
            "model": pipeline,
            "text_columns": text_columns,
            "target_column": args.target_column,
            "reference_labels": y.tolist(),
        }
    else:
        print("Computing embeddings for semantic retrieval...")
        reference_embeddings = compute_embeddings(X.tolist())
        faiss_index = build_faiss_index(reference_embeddings)

        model_bundle = {
            "model": pipeline,
            "text_columns": text_columns,
            "target_column": args.target_column,
            "reference_texts": X.tolist(),
            "reference_labels": y.tolist(),
            "reference_records": df.loc[X.index].fillna("").astype(str).to_dict(orient="records"),
            "reference_embeddings": reference_embeddings,
            "faiss_index": faiss_index,
        }
    joblib.dump(model_bundle, output_path)

    print(f"Saved model to: {output_path}")


if __name__ == "__main__":
    main()
