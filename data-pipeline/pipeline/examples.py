"""Choose example sentences for each verb from Tatoeba matches."""
from __future__ import annotations

import heapq
from dataclasses import dataclass

from .common import PERSONS, WORD_RE
from .tatoeba import Match

TENSE_PRIORITY = ["praesens", "praeteritum", "konjunktivII", "konjunktivI"]
PRONOUN_PERSON = {"ich": "ich", "du": "du", "er": "er_sie_es", "es": "er_sie_es", "wir": "wir", "ihr": "ihr"}
TENSE_SCORE = {"praesens": 0.0, "praeteritum": 1.0, "perfekt": 1.5, "konjunktivII": 3.0, "konjunktivI": 4.0, None: 5.0}


@dataclass(order=True)
class Candidate:
    score: float
    sentence_id: int
    focus: list
    tense: str | None
    person: str | None


def classify(match: Match, words: list[str], aux_present: set[str], aux_past: set[str]) -> tuple[str | None, str | None]:
    """(tense, person) for a match; None where the sentence does not settle it."""
    if match.kind in ("finite", "split"):
        tense = next((t for t in TENSE_PRIORITY if any(tt == t for tt, _ in match.tenses)), None)
        persons = {p for t, p in match.tenses if t == tense}
        if len(persons) == 1:
            return tense, next(iter(persons))
        lowered = {w.lower() for w in words}
        evidence = {PRONOUN_PERSON[w] for w in lowered if w in PRONOUN_PERSON} & persons
        return tense, next(iter(evidence)) if len(evidence) == 1 else None
    if match.kind == "partizipII":
        if any(w.lower() in aux_present for w in words):
            return "perfekt", None
        return None, None
    return None, None


def score(tense: str | None, person: str | None, n_words: int, text: str, shared: int = 1) -> float:
    s = TENSE_SCORE.get(tense, 5.0) + abs(n_words - 7) * 0.3
    if shared > 1:  # the form also belongs to another verb, so the match may be wrong
        s += 2.0
    if person is None:
        s += 0.5
    if any(ch.isdigit() for ch in text) or '"' in text or "„" in text:
        s += 1.0
    return s


class ExamplePicker:
    """Keeps the best K candidates per verb while streaming through the sentences."""

    def __init__(self, keep: int = 40):
        self.keep = keep
        self.heaps: dict[str, list] = {}

    def offer(self, verb: str, cand: Candidate) -> None:
        heap = self.heaps.setdefault(verb, [])
        item = (-cand.score, -cand.sentence_id, cand)
        if len(heap) < self.keep:
            heapq.heappush(heap, item)
        elif item > heap[0]:
            heapq.heapreplace(heap, item)

    def best(self, verb: str, limit: int = 3) -> list[Candidate]:
        cands = sorted(c for _, _, c in self.heaps.get(verb, []))
        chosen: list[Candidate] = []
        seen_tenses: set = set()
        for c in cands:  # first pass: one per tense
            if c.tense not in seen_tenses:
                chosen.append(c)
                seen_tenses.add(c.tense)
            if len(chosen) >= limit:
                break
        for c in cands:  # fill up with the next best
            if len(chosen) >= limit:
                break
            if c not in chosen:
                chosen.append(c)
        return sorted(chosen)


def sentence_words(text: str) -> list[str]:
    return WORD_RE.findall(text)


__all__ = ["Candidate", "ExamplePicker", "classify", "score", "sentence_words", "PERSONS"]
