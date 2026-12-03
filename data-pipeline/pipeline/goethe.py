"""Goethe-Institut word lists (A1/A2/B1) -> {infinitive: level}.

The lists are copyrighted. We read the PDFs from data-pipeline/raw (git-ignored) and keep
only a derived per-verb level flag. No list text, example sentence or ordering is stored.

pdftotext -layout puts each headword in its own column segment: a single lowercase word,
optionally preceded by "(sich)"/"sich" and followed by ", <forms>". Example sentences start
with a capital letter and have several words, so they do not match. Candidates are later
intersected with Kaikki verb lemmas, which removes adjectives and other words ending in -n.
"""
from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path

LISTS = {
    "A1": ("A1_SD1_Wortliste_02.pdf", "https://www.goethe.de/pro/relaunch/prf/de/A1_SD1_Wortliste_02.pdf"),
    "A2": ("Goethe-Zertifikat_A2_Wortliste.pdf", "https://www.goethe.de/pro/relaunch/prf/de/Goethe-Zertifikat_A2_Wortliste.pdf"),
    "B1": ("Goethe-Zertifikat_B1_Wortliste.pdf", "https://www.goethe.de/pro/relaunch/prf/de/Goethe-Zertifikat_B1_Wortliste.pdf"),
}
PROVENANCE = "goethe-wortliste"

_SEGMENT_SPLIT = re.compile(r"\s{2,}")
_HEADWORD = re.compile(r"^(?:\(sich\)\s+|sich\s+)?([a-zäöüß]+n)(?:\s*\(sich\))?(?:,.*)?$")


def pdf_text(pdf: Path) -> str:
    exe = shutil.which("pdftotext")
    if not exe:
        raise SystemExit("pdftotext (Poppler) is required to read the Goethe word lists")
    out = subprocess.run([exe, "-enc", "UTF-8", "-layout", str(pdf), "-"], check=True, capture_output=True)
    return out.stdout.decode("utf-8", errors="replace")


def headword_candidates(text: str) -> set[str]:
    found: set[str] = set()
    for line in text.splitlines():
        for seg in _SEGMENT_SPLIT.split(line.strip()):
            m = _HEADWORD.match(seg.strip())
            if m:
                found.add(m.group(1))
    return found


def load_levels(raw_dir: Path) -> dict[str, str]:
    """Lowest level wins when a verb is on several lists. Missing PDFs are skipped."""
    levels: dict[str, str] = {}
    for level in ("B1", "A2", "A1"):  # later (lower) levels overwrite
        pdf = raw_dir / LISTS[level][0]
        if not pdf.exists():
            print(f"  goethe: {pdf.name} missing, skipping {level}")
            continue
        for word in headword_candidates(pdf_text(pdf)):
            levels[word] = level
    return levels
