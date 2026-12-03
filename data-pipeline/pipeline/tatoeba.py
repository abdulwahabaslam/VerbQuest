"""Tatoeba sentences (mostly CC BY 2.0 FR) matched to verbs by inflected form.

Matching is token-based, never substring-based:
- a token matches a verb if it equals one of the verb's single-word forms; case must match,
  except for the sentence-initial token (so the noun "Essen" does not match "essen");
- a separable verb in a main clause matches when its finite base form ("stehe") is followed
  later by its prefix ("auf") right before punctuation or the end of the sentence;
- when that split match fires, the base verb ("stehen") does not also claim the same token;
- tokens that are far more common as function words (einen, meinen, sein ...) never match.
"""
from __future__ import annotations

import bz2
import re
from dataclasses import dataclass
from pathlib import Path

from .common import WORD_RE

LICENSE = "CC BY 2.0 FR"
SOURCE = {"name": "Tatoeba", "url": "https://tatoeba.org", "license": LICENSE,
          "note": "Per-sentence author attribution is kept on each example."}

# Homographs that are overwhelmingly articles, pronouns or possessives in running text.
STOP_FORMS = {
    "sein", "seine", "seinen", "seiner", "seinem", "meine", "meinen", "meiner", "meinem",
    "deine", "deinen", "einen", "eine", "einer", "einem", "ein", "unsere", "unseren",
    "eure", "euren", "ihre", "ihren", "weise", "wiegen", "laut", "acht", "statt", "trotz",
}
TOKEN_RE = re.compile(r"[^\W\d_]+|[.,;:!?…\"“”„»«()\-–]")
CLAUSE_END = set(".,;:!?…\"“”»«)–-")


@dataclass
class Sentence:
    id: int
    text: str
    user: str


@dataclass
class Match:
    verb: str
    focus: list[str]  # surface forms as written in the sentence
    kind: str  # 'finite' | 'split' | 'partizipII' | 'infinitive' | 'partizipI'
    tenses: set  # {(tense, person)} for finite/split
    token_index: int
    shared: int = 1  # how many verbs own this surface form
    homograph: bool = False  # the form is also an adjective, adverb or function word


def _read_tsv(path: Path):
    with bz2.open(path, "rt", encoding="utf-8") as fh:
        for line in fh:
            yield line.rstrip("\n").split("\t")


def load_sentences(path: Path) -> dict[int, Sentence]:
    out = {}
    for row in _read_tsv(path):
        if len(row) >= 4:
            user = row[3] if row[3] != r"\N" else ""
            out[int(row[0])] = Sentence(int(row[0]), row[2], user)
    return out


def load_links(path: Path) -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    for row in _read_tsv(path):
        if len(row) >= 2:
            out.setdefault(int(row[0]), []).append(int(row[1]))
    return out


class Matcher:
    def __init__(self, verbs: dict, nonverbs: set[str] | None = None):
        self.nonverbs = nonverbs or set()
        self.forms: dict[str, list[tuple[str, str, set]]] = {}  # token -> [(verb, kind, tenses)]
        self.split: dict[tuple[str, str], list[tuple[str, set]]] = {}
        for word, kv in verbs.items():
            for form, tenses in kv.finite_forms.items():
                if form not in STOP_FORMS:
                    self.forms.setdefault(form, []).append((word, "finite", tenses))
            for form, label in kv.nonfinite_forms.items():
                if form not in STOP_FORMS:
                    self.forms.setdefault(form, []).append((word, label, set()))
            for key, tenses in kv.split_forms.items():
                if key[0] not in STOP_FORMS:
                    self.split.setdefault(key, []).append((word, tenses))

    def match(self, text: str) -> list[Match]:
        tokens = TOKEN_RE.findall(text)
        words = [(i, t) for i, t in enumerate(tokens) if WORD_RE.fullmatch(t)]
        if not words:
            return []
        first_index = words[0][0]
        found: dict[str, Match] = {}
        claimed: set[int] = set()

        # Separable verbs split across the clause.
        for pos, (i, tok) in enumerate(words):
            nxt = tokens[i + 1] if i + 1 < len(tokens) else "."
            if nxt not in CLAUSE_END:
                continue
            for j, base in words[:pos]:
                cand = base if j != first_index else base.lower()
                owners = self.split.get((cand, tok), [])
                for verb, tenses in owners:
                    if verb not in found:
                        found[verb] = Match(verb, [base, tok], "split", set(tenses), j, len(owners))
                        claimed.add(j)

        for i, tok in words:
            if i in claimed:
                continue
            keys = [tok] if i != first_index else list(dict.fromkeys([tok, tok.lower()]))
            for key in keys:
                owners = self.forms.get(key, [])
                n_owners = len({o[0] for o in owners})
                homograph = key in self.nonverbs
                for verb, kind, tenses in owners:
                    prev = found.get(verb)
                    if prev is None or (prev.kind != "finite" and kind == "finite") or (prev.homograph and not homograph):
                        found[verb] = Match(verb, [tok], kind, set(tenses), i, n_owners, homograph)
        return list(found.values())
