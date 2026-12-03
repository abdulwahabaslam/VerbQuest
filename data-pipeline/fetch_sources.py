#!/usr/bin/env python3
"""Downloads the raw sources for build_dataset.py into data-pipeline/raw (git-ignored).

    python data-pipeline/fetch_sources.py [--force]

About 800 MB in total; existing files are kept unless --force is given. Wikidata is queried
later by build_dataset.py itself (cached in raw/wikidata_forms.json).
"""
from __future__ import annotations

import argparse
import shutil
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pipeline import goethe  # noqa: E402
from pipeline.common import RAW  # noqa: E402
from pipeline.nonverbs import POS_FILES  # noqa: E402

KAIKKI = "https://kaikki.org/dictionary/{lang}/pos-{pos}/kaikki.org-dictionary-{lang}-by-pos-{pos}.jsonl"
TATOEBA = "https://downloads.tatoeba.org/exports/per_language/{path}"

SOURCES = {
    "german-verbs.jsonl": KAIKKI.format(lang="German", pos="verb"),
    "urdu-verbs.jsonl": KAIKKI.format(lang="Urdu", pos="verb"),
    **{f"german-{p}.jsonl": KAIKKI.format(lang="German", pos=p) for p in POS_FILES},
    "deu_sentences_detailed.tsv.bz2": TATOEBA.format(path="deu/deu_sentences_detailed.tsv.bz2"),
    "eng_sentences_detailed.tsv.bz2": TATOEBA.format(path="eng/eng_sentences_detailed.tsv.bz2"),
    "urd_sentences_detailed.tsv.bz2": TATOEBA.format(path="urd/urd_sentences_detailed.tsv.bz2"),
    "deu-eng_links.tsv.bz2": TATOEBA.format(path="deu/deu-eng_links.tsv.bz2"),
    "deu-urd_links.tsv.bz2": TATOEBA.format(path="deu/deu-urd_links.tsv.bz2"),
    **{name: url for name, url in goethe.LISTS.values()},
}


def download(url: str, dest: Path) -> None:
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "verbquest-data-pipeline/0.1"})
    with urllib.request.urlopen(req, timeout=120) as resp, tmp.open("wb") as out:
        shutil.copyfileobj(resp, out, length=1 << 20)
    tmp.replace(dest)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="download again even if the file exists")
    args = ap.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in SOURCES.items():
        dest = RAW / name
        if dest.exists() and not args.force:
            print(f"have {name}")
            continue
        print(f"get  {name} <- {url}")
        download(url, dest)
    print(f"done; files are in {RAW}")


if __name__ == "__main__":
    main()
