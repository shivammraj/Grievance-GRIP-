"""GRIP Prompt 3: Multilingual Embeddings, Taxonomy Classification, and Evaluation."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import normalize

from constants import CONFIDENCE_CUTOFF, EMBEDDING_MODEL_NAME

logger = logging.getLogger("grip-worker.classify")
ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
MODEL_NAME = EMBEDDING_MODEL_NAME


def compute_embeddings(texts: list[str], cache_path: Path | None = None) -> tuple[np.ndarray, str]:
    resolved_cache = cache_path or (DATA_DIR / "embeddings.npy")
    if resolved_cache.exists():
        arr = np.load(resolved_cache)
        if len(arr) == len(texts):
            return arr, "cached"

    try:
        from sentence_transformers import SentenceTransformer

        model = SentenceTransformer(MODEL_NAME)
        emb = model.encode(texts, batch_size=64, show_progress_bar=False, normalize_embeddings=True)
        emb = np.asarray(emb, dtype=np.float32)
        backend = MODEL_NAME
    except (ImportError, OSError, RuntimeError) as exc:
        logger.warning("Falling back to deterministic TF-IDF SVD embeddings: %s", exc)
        # Fast deterministic 384-dim multilingual char-ngram fallback when sentence-transformers is not installed
        vec = TfidfVectorizer(
            analyzer="char_wb", ngram_range=(3, 5), max_features=12000, sublinear_tf=True
        )
        tfidf = vec.fit_transform(texts)
        n_comp = min(384, max(1, tfidf.shape[1] - 1), max(1, tfidf.shape[0] - 1))
        svd = TruncatedSVD(n_components=n_comp, random_state=42)
        reduced = normalize(svd.fit_transform(tfidf)).astype(np.float32)
        if reduced.shape[1] < 384:
            pad = np.zeros((reduced.shape[0], 384 - reduced.shape[1]), dtype=np.float32)
            emb = np.hstack([reduced, pad])
        else:
            emb = reduced
        backend = "tfidf-char-svd-384-fallback"

    resolved_cache.parent.mkdir(parents=True, exist_ok=True)
    np.save(resolved_cache, emb)
    return emb, backend


def classify_complaints(
    input_path: Path = DATA_DIR / "complaints_clean.csv",
    output_path: Path = DATA_DIR / "complaints_classified.csv",
) -> dict[str, Any]:
    df = pd.read_csv(input_path)
    texts = df["text_redacted"].fillna("").astype(str).tolist()
    embeddings, backend = compute_embeddings(texts)

    # Combined target: category::subcategory
    targets = (
        df["category"].fillna("Unknown") + "::" + df["subcategory"].fillna("unknown")
    ).tolist()
    X_train, X_test, y_train, y_test = train_test_split(
        embeddings, targets, test_size=0.2, random_state=42, stratify=targets
    )

    clf = LogisticRegression(max_iter=1000, C=4.0, random_state=42)
    clf.fit(X_train, y_train)

    y_pred = clf.predict(X_test)
    macro_f1 = float(f1_score(y_test, y_pred, average="macro"))
    labels = sorted(list(set(targets)))
    report_dict = classification_report(
        y_test, y_pred, labels=labels, output_dict=True, zero_division=0
    )
    cm = confusion_matrix(y_test, y_pred, labels=labels).tolist()

    # Predict on all rows + confidence cutoff
    all_probs = clf.predict_proba(embeddings)
    best_idx = np.argmax(all_probs, axis=1)
    best_conf = all_probs[np.arange(len(df)), best_idx]
    all_preds = clf.classes_[best_idx]

    pred_cats = [p.split("::", 1)[0] for p in all_preds]
    pred_subs = [p.split("::", 1)[1] for p in all_preds]
    df["category"] = pred_cats
    df["subcategory"] = pred_subs
    df["needs_review"] = best_conf < CONFIDENCE_CUTOFF

    df.to_csv(output_path, index=False)

    metrics_record = {
        "name": "taxonomy_classifier_macro_f1",
        "value": round(macro_f1, 4),
        "details": {
            "note": "evaluated on synthetic data",
            "embedding_backend": backend,
            "confidence_cutoff": CONFIDENCE_CUTOFF,
            "needs_review_count": int(df["needs_review"].sum()),
            "labels": labels,
            "per_class": {
                lbl: {
                    "precision": round(report_dict[lbl]["precision"], 4),
                    "recall": round(report_dict[lbl]["recall"], 4),
                    "f1": round(report_dict[lbl]["f1-score"], 4),
                    "support": int(report_dict[lbl]["support"]),
                }
                for lbl in labels
                if lbl in report_dict
            },
            "confusion_matrix": cm,
        },
    }
    (DATA_DIR / "model_metrics.json").write_text(
        json.dumps(metrics_record, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return metrics_record


if __name__ == "__main__":
    metrics = classify_complaints()
    print(f"Macro F1: {metrics['value']:.4f} ({metrics['details']['note']})")
    print(f"Embedding backend: {metrics['details']['embedding_backend']}")
    print(f"Needs review (<{CONFIDENCE_CUTOFF}): {metrics['details']['needs_review_count']}")
