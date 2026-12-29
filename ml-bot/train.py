"""
SpodBot Custom Hinglish + English Intent Classifier Trainer
Trains a lightweight TF-IDF (word + char_wb) + LogisticRegression model
and exports compact pure-JSON weights directly for Node inference (~1 MB RAM, <1ms latency on 937 MiB VPS!).
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import FeatureUnion, Pipeline

ROOT = Path(__file__).resolve().parent
DATASET_PATH = ROOT / "dataset.json"
EXPORT_PATH = ROOT.parent / "backend" / "src" / "ml" / "bot_model.json"


def normalize_text(text: str) -> str:
    return " ".join(str(text or "").lower().strip().split())


def load_dataset(path: Path) -> tuple[list[str], list[str]]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    texts: list[str] = []
    labels: list[str] = []
    for intent, examples in raw["intents"].items():
        for ex in examples:
            clean = normalize_text(ex)
            if clean:
                texts.append(clean)
                labels.append(intent)
    return texts, labels


def build_pipeline() -> Pipeline:
    features = FeatureUnion(
        [
            (
                "word",
                TfidfVectorizer(
                    analyzer="word",
                    ngram_range=(1, 2),
                    min_df=1,
                    max_features=900,
                    sublinear_tf=True,
                    lowercase=True,
                    token_pattern=r"(?u)\b[\w+]+\b",
                ),
            ),
            (
                "char",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(3, 4),
                    min_df=2,
                    max_features=1100,
                    sublinear_tf=True,
                    lowercase=True,
                ),
            ),
        ]
    )
    clf = LogisticRegression(
        C=6.0,
        max_iter=1500,
        class_weight="balanced",
        solver="lbfgs",
    )
    return Pipeline([("features", features), ("clf", clf)])


def export_model(pipeline: Pipeline, texts: list[str], labels: list[str], cv_acc: float, cv_f1: float) -> None:
    union: FeatureUnion = pipeline.named_steps["features"]
    word_vec: TfidfVectorizer = dict(union.transformer_list)["word"]
    char_vec: TfidfVectorizer = dict(union.transformer_list)["char"]
    clf: LogisticRegression = pipeline.named_steps["clf"]

    # Round floats to 3 decimals & prune near-zero weights -> compact ~180 KB JSON for low-RAM VPS
    def round_list(arr) -> list[float]:
        return [round(float(x), 3) for x in arr]

    word_vocab = {k: int(v) for k, v in sorted(word_vec.vocabulary_.items(), key=lambda kv: kv[1])}
    char_vocab = {k: int(v) for k, v in sorted(char_vec.vocabulary_.items(), key=lambda kv: kv[1])}
    n_word = len(word_vocab)
    n_char = len(char_vocab)

    sparse_coef = []
    for row in clf.coef_:
        entries = []
        for idx, val in enumerate(row):
            if abs(val) >= 0.08:
                entries.append([idx, round(float(val), 3)])
        sparse_coef.append(entries)

    payload = {
        "version": 1,
        "meta": {
            "trainedAt": datetime.now(timezone.utc).isoformat(),
            "samples": len(texts),
            "intentCount": len(clf.classes_),
            "cvAccuracy": round(cv_acc, 4),
            "cvMacroF1": round(cv_f1, 4),
            "wordFeatures": n_word,
            "charFeatures": n_char,
        },
        "classes": [str(c) for c in clf.classes_],
        "wordNgramRange": list(word_vec.ngram_range),
        "charNgramRange": list(char_vec.ngram_range),
        "wordVocab": word_vocab,
        "wordIdf": round_list(word_vec.idf_),
        "charVocab": char_vocab,
        "charIdf": round_list(char_vec.idf_),
        "intercept": round_list(clf.intercept_),
        "sparseCoef": sparse_coef,
    }

    EXPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    EXPORT_PATH.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    size_kb = EXPORT_PATH.stat().st_size / 1024
    print(f"\nExported -> {EXPORT_PATH} ({size_kb:.1f} KB)")


def main() -> None:
    texts, labels = load_dataset(DATASET_PATH)
    print(f"Loaded {len(texts)} samples across {len(set(labels))} intents")

    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_preds = cross_val_predict(build_pipeline(), texts, labels, cv=skf)
    cv_acc = float(accuracy_score(labels, cv_preds))
    cv_f1 = float(f1_score(labels, cv_preds, average="macro"))

    print(f"5-Fold CV Accuracy: {cv_acc * 100:.1f}%")
    print(f"5-Fold CV Macro F1: {cv_f1 * 100:.1f}%")

    # Print sample errors so dataset can be refined easily
    errors = [(t, y, p) for t, y, p in zip(texts, labels, cv_preds) if y != p]
    if errors:
        print(f"\nMisclassified examples ({len(errors)}):")
        for t, y, p in errors[:12]:
            print(f"  - '{t}' | true={y} pred={p}")

    # Fit final model on 100% of dataset and export JSON weights for Node runtime
    final_pipe = build_pipeline()
    final_pipe.fit(texts, labels)
    export_model(final_pipe, texts, labels, cv_acc, cv_f1)

    # Quick interactive sanity checks
    probes = [
        "slwd rvrb on kr do",
        "yaar neend aa rahi hai 30m baad off krna",
        "kesariya lagao bhai",
        "breakup ho gaya mood off hai",
        "mera top song kya hai",
        "cricket score batao aaj ka",
    ]
    print("\nLive Sanity Checks:")
    probs = final_pipe.predict_proba(probes)
    classes = list(final_pipe.classes_)
    for q, p_row in zip(probes, probs):
        best_i = int(np.argmax(p_row))
        print(f"  '{q}' -> {classes[best_i]} ({p_row[best_i]*100:.1f}%)")


if __name__ == "__main__":
    main()
