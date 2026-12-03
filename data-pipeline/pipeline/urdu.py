"""Urdu translation layer: Urdu verbs from Kaikki (English Wiktionary, CC BY-SA 4.0) joined to
German verbs through identical English glosses ("to go" = "to go").

This is an indirect match through English, so every Urdu gloss is marked needs-review.
Missing Urdu is normal and expected.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from .common import split_top_level, strip_parens

SOURCE = {"name": "Wiktionary (English) Urdu entries, via Kaikki.org", "url": "https://kaikki.org/dictionary/Urdu/",
          "license": "CC BY-SA 4.0 / GFDL", "note": "Matched to German verbs through identical English glosses; needs native review."}
FORM_OF = re.compile(r"\b(inflection|participle|adjectival|form|conjunctive|causative) of\b", re.I)
ARABIC = re.compile(r"^[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF ]+$")


def _norm(gloss: str) -> str:
    return re.sub(r"\s+", " ", strip_parens(gloss).lower()).strip(" .")


def load_index(path: Path) -> dict[str, list[str]]:
    """{normalised english gloss: [urdu lemma, ...]} in file order."""
    index: dict[str, list[str]] = {}
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            rec = json.loads(line)
            word = rec.get("word", "").strip()
            if rec.get("pos") != "verb" or not ARABIC.match(word):
                continue
            for s in rec.get("senses", []):
                tags = set(s.get("tags", []))
                if tags & {"form-of", "alt-of", "obsolete", "archaic"} or s.get("form_of"):
                    continue
                for g in s.get("glosses", [])[-1:]:
                    if FORM_OF.search(g):
                        continue
                    for part in split_top_level(strip_parens(g)):
                        key = _norm(part)
                        if key.startswith("to ") and word not in index.setdefault(key, []):
                            index[key].append(word)
    return index


def lookup(index: dict[str, list[str]], english: list[str], limit: int = 2) -> list[str]:
    """Urdu verbs for the first English gloss that has a match (primary meaning first)."""
    for gloss in english[:2]:
        hits = index.get(_norm(gloss))
        if hits:
            return hits[:limit]
    return []
