from __future__ import annotations

import re
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parents[1]
RAW = PIPELINE_DIR / "raw"
CONTENT = PIPELINE_DIR / "content"
REPO = PIPELINE_DIR.parent
OUT_DATASET = REPO / "src" / "data" / "processed" / "dataset.json"
OUT_REPORT = REPO / "docs" / "data-quality-report.md"

PERSONS = ["ich", "du", "er_sie_es", "wir", "ihr", "sie_Sie"]
PERSON_TAGS = {
    ("first-person", "singular"): "ich",
    ("second-person", "singular"): "du",
    ("third-person", "singular"): "er_sie_es",
    ("first-person", "plural"): "wir",
    ("second-person", "plural"): "ihr",
    ("third-person", "plural"): "sie_Sie",
}

WORD_RE = re.compile(r"[^\W\d_]+")  # any run of Unicode letters


def strip_parens(text: str) -> str:
    """Remove (...) and [...] groups, including nested ones, and tidy spaces."""
    prev = None
    while prev != text:
        prev = text
        text = re.sub(r"\([^()]*\)|\[[^\[\]]*\]", "", text)
    return re.sub(r"\s+", " ", text).strip(" ,;:")


def split_top_level(text: str, seps: str = ",;") -> list[str]:
    parts, depth, cur = [], 0, []
    for ch in text:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth = max(0, depth - 1)
        if ch in seps and depth == 0:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    parts.append("".join(cur))
    return [p.strip() for p in parts if p.strip()]
