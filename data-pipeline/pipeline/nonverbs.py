"""Lowercase German words that are adjectives, adverbs or function words (Kaikki, CC BY-SA 4.0).

Some verb forms are spelled like such words (heute: heuen/today, letzte: letzen/last,
berühmt: berühmen/famous). Those tokens are not counted towards a verb's frequency and
examples built on them are penalised. The set is cached in raw/nonverb_forms.txt.
"""
from __future__ import annotations

import json
from pathlib import Path

POS_FILES = ["adj", "adv", "det", "pron", "prep", "conj", "num", "particle"]


def load(raw: Path) -> set[str]:
    cache = raw / "nonverb_forms.txt"
    sources = [raw / f"german-{p}.jsonl" for p in POS_FILES]
    present = [s for s in sources if s.exists()]
    if cache.exists() and all(cache.stat().st_mtime >= s.stat().st_mtime for s in present):
        return set(cache.read_text(encoding="utf-8").split())
    if not present:
        print("  nonverbs: no Kaikki POS files found; homograph filtering limited to the built-in stoplist")
        return set()
    words: set[str] = set()
    for path in present:
        with path.open(encoding="utf-8") as fh:
            for line in fh:
                rec = json.loads(line)
                if rec.get("lang_code") != "de":
                    continue
                for w in [rec.get("word", "")] + [f.get("form", "") for f in rec.get("forms", [])]:
                    w = w.strip()
                    if w and " " not in w and w[:1].islower() and w.isalpha():
                        words.add(w)
        print(f"  nonverbs: {path.name} read, {len(words)} words so far")
    cache.write_text("\n".join(sorted(words)), encoding="utf-8")
    return words
