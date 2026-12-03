"""Kaikki.org extract of English Wiktionary, German verbs (CC BY-SA 4.0 / GFDL).

Parses each lemma that has a de-conj table into the app's Verb fields. Parsing is
heuristic: Wiktionary formatting varies, so missing pieces stay None.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

from .common import PERSON_TAGS, PERSONS, split_top_level, strip_parens

SOURCE = {
    "name": "Wiktionary (English), via Kaikki.org",
    "url": "https://kaikki.org/dictionary/German/",
    "license": "CC BY-SA 4.0 / GFDL",
}

MODALS = {"dürfen", "können", "mögen", "müssen", "sollen", "wollen"}
AUXILIARIES = {"sein", "haben", "werden"}
# Senses with these tags are not used for the main translation list.
SKIP_SENSE_TAGS = {"obsolete", "archaic", "dialectal", "rare", "form-of", "alt-of", "dated", "historical", "Austria", "Switzerland", "regional"}
LABEL_TAGS = {"transitive", "intransitive", "reflexive", "colloquial", "informal", "formal", "figuratively", "impersonal", "slang", "vulgar", "literary", "with-dative", "with-accusative", "with-genitive"}


@dataclass
class KaikkiVerb:
    infinitive: str
    conjugations: dict
    auxiliary: str | None
    verb_class: str | None
    separable_prefix: str | None
    separable_conflict: bool
    reflexive: str  # 'always' | 'sometimes' | 'never'
    senses: list[dict]  # [{gloss, short, tags}]
    # every inflected surface form, for sentence matching
    finite_forms: dict = field(default_factory=dict)  # form -> set of (tense, person)
    nonfinite_forms: dict = field(default_factory=dict)  # form -> label ('infinitive','partizipII',...)
    split_forms: dict = field(default_factory=dict)  # (base, prefix) -> set of (tense, person)
    variants: dict = field(default_factory=dict)  # (tense, person) -> set of all listed forms


def _first(forms: list[dict], must: set[str], banned: set[str]) -> str | None:
    for f in forms:
        tags = set(f.get("tags", []))
        if must <= tags and not (tags & banned):
            text = f.get("form", "").strip()
            if text and text != "-":
                return text
    return None


def _person_table(forms, mood_tags: set[str]) -> dict | None:
    banned = {"subordinate-clause", "multiword-construction", "rare", "formal"}
    table = {}
    for (p, n), person in PERSON_TAGS.items():
        val = _first(forms, mood_tags | {p, n}, banned)
        if val is None:
            return None
        table[person] = val
    return table


def _head_arg(rec: dict) -> str | None:
    for t in rec.get("head_templates", []):
        if t.get("name") == "de-verb":
            return t.get("args", {}).get("1") or ""
    return None


def _separable_prefix(rec: dict) -> str | None:
    arg = _head_arg(rec)
    if not arg:
        return None
    base = arg.split("<", 1)[0]
    if "." in base:
        prefix = base.split(".")[0]
        if prefix and base.replace(".", "") == rec["word"]:
            return prefix
    return None


def _auxiliary(forms) -> str | None:
    vals = {f["form"] for f in forms if "auxiliary" in f.get("tags", []) and f.get("source") == "conjugation"}
    if "haben or sein" in vals or {"haben", "sein"} <= vals:
        return "haben_or_sein"
    if "sein" in vals:
        return "sein"
    if "haben" in vals:
        return "haben"
    return None


def _verb_class(forms) -> str | None:
    for f in forms:
        if "table-tags" in f.get("tags", []):
            return f["form"]
    return None


def _clean_gloss(gloss: str) -> str:
    short = strip_parens(gloss)
    short = re.sub(r"\s+", " ", short).strip(" .")
    return short


def _senses(records: list[dict]) -> list[dict]:
    out = []
    for rec in records:
        for s in rec.get("senses", []):
            tags = set(s.get("tags", []))
            if "form-of" in tags or "alt-of" in tags or s.get("form_of") or s.get("alt_of"):
                continue
            glosses = s.get("glosses") or []
            if not glosses:
                continue
            gloss = glosses[-1]
            if gloss.lower().startswith(("inflection of", "alternative", "obsolete", "nonstandard", "misspelling")):
                continue
            out.append({"gloss": gloss, "short": _clean_gloss(gloss), "tags": sorted(tags)})
    return out


def _collect_variants(kv: KaikkiVerb, forms: list[dict]) -> None:
    banned = {"subordinate-clause", "multiword-construction"}
    for tense, must in (("praesens", {"indicative", "present"}), ("praeteritum", {"indicative", "preterite"})):
        for (p, n), person in PERSON_TAGS.items():
            for f in forms:
                tags = set(f.get("tags", []))
                if (must | {p, n}) <= tags and not (tags & banned) and f.get("form", "-") != "-":
                    kv.variants.setdefault((tense, person), set()).add(f["form"].strip())


def _collect_surface_forms(kv: KaikkiVerb, forms: list[dict]) -> None:
    """Index every conjugation form for matching against Tatoeba sentences."""
    tense_of = [
        ({"indicative", "present"}, "praesens"),
        ({"indicative", "preterite"}, "praeteritum"),
        ({"subjunctive-i"}, "konjunktivI"),
        ({"subjunctive-ii"}, "konjunktivII"),
    ]
    for f in forms:
        if f.get("source") != "conjugation":
            continue
        tags = set(f.get("tags", []))
        text = f.get("form", "").strip()
        if not text or text == "-" or "multiword-construction" in tags or "imperative" in tags:
            continue
        person = next((pp for (p, n), pp in PERSON_TAGS.items() if p in tags and n in tags), None)
        tense = next((t for must, t in tense_of if must <= tags), None)
        if tense and person:
            words = text.split()
            if len(words) == 1:
                kv.finite_forms.setdefault(text, set()).add((tense, person))
            elif len(words) == 2 and kv.separable_prefix and words[1] == kv.separable_prefix:
                kv.split_forms.setdefault((words[0], words[1]), set()).add((tense, person))
        elif " " not in text:
            if "participle" in tags and "past" in tags:
                kv.nonfinite_forms[text] = "partizipII"
            elif "participle" in tags and "present" in tags:
                kv.nonfinite_forms[text] = "partizipI"
            elif "infinitive" in tags:
                kv.nonfinite_forms[text] = "infinitive"


def parse(path: Path) -> dict[str, KaikkiVerb]:
    """Returns {infinitive: KaikkiVerb} for lemmas with a conjugation table."""
    by_word: dict[str, list[dict]] = {}
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            rec = json.loads(line)
            if rec.get("pos") != "verb" or rec.get("lang_code") != "de":
                continue
            word = rec.get("word", "")
            if " " in word or not word[:1].islower():
                continue
            by_word.setdefault(word, []).append(rec)

    verbs: dict[str, KaikkiVerb] = {}
    for word, records in by_word.items():
        with_table = [r for r in records if any(f.get("source") == "conjugation" for f in r.get("forms", []))]
        if not with_table:
            continue
        main = with_table[0]
        forms = main["forms"]
        prefixes = {_separable_prefix(r) for r in with_table}
        prefix = _separable_prefix(main)
        senses = _senses(records)
        if not senses:
            continue
        refl_count = sum("reflexive" in s["tags"] for s in senses)
        reflexive = "always" if refl_count == len(senses) else "sometimes" if refl_count else "never"

        conj: dict = {
            "praesens": _person_table(forms, {"indicative", "present"}),
            "praeteritum": _person_table(forms, {"indicative", "preterite"}),
            "konjunktivI": _person_table(forms, {"subjunctive-i"}),
            "konjunktivII": _person_table(forms, {"subjunctive-ii"}),
            "partizipI": _first(forms, {"participle", "present"}, {"multiword-construction"}),
            "partizipII": _first(forms, {"participle", "past"}, {"multiword-construction"}),
        }
        imp_du = _first(forms, {"imperative", "second-person", "singular"}, set())
        imp_ihr = _first(forms, {"imperative", "second-person", "plural"}, set())
        if imp_du or imp_ihr:
            conj["imperativ"] = {k: v for k, v in (("du", imp_du), ("ihr", imp_ihr)) if v}

        kv = KaikkiVerb(
            infinitive=word,
            conjugations={k: v for k, v in conj.items() if v},
            auxiliary=_auxiliary(forms),
            verb_class=_verb_class(forms),
            separable_prefix=prefix,
            separable_conflict=len(prefixes) > 1,
            reflexive=reflexive,
            senses=senses,
        )
        _collect_surface_forms(kv, forms)
        _collect_variants(kv, forms)
        verbs[word] = kv
    return verbs


def verb_type(kv: KaikkiVerb) -> str | None:
    if kv.infinitive in AUXILIARIES:
        return "auxiliary"
    if kv.infinitive in MODALS:
        return "modal"
    cls = (kv.verb_class or "").lower()
    if not cls or cls == "no-table-tags":
        return None
    if cls == "irregular weak":  # Wiktionary's name for German "mixed" verbs (bringen, denken)
        return "mixed"
    if cls == "weak":
        return "regular"
    # strong, irregular strong, strong weak (both patterns), preterite-present ("present"), irregular
    return "irregular"


def _usable_parts(short: str) -> list[str]:
    """Short "to ..." glosses only; descriptive glosses ("forms the perfect aspect") are skipped."""
    parts = split_top_level(short)
    if not parts or not parts[0].startswith("to "):
        return []
    keep = [parts[0]] if len(parts[0]) <= 40 and len(parts[0].split()) <= 5 else []
    for p in parts[1:]:
        words = p.split()
        if p.startswith(("or ", "and ", "etc")) or len(p) > 40:
            continue
        if p.startswith("to ") and len(words) <= 5 or len(words) <= 2:
            keep.append(p)
    return keep


def english_translations(kv: KaikkiVerb, limit: int = 5) -> list[str]:
    """Short glosses for the main translation list, most common senses first."""
    preferred = [s for s in kv.senses if not (set(s["tags"]) & SKIP_SENSE_TAGS)] or kv.senses
    out: list[str] = []
    for s in preferred:
        for part in _usable_parts(s["short"]):
            if part not in out:
                out.append(part)
            if len(out) >= limit:
                return out
    if not out:  # no "to ..." gloss at all: fall back to the first short gloss
        first = next((s["short"] for s in preferred if s["short"]), "")
        if first and len(first) <= 60:
            out.append(first)
    return out


def sense_records(kv: KaikkiVerb, verb_id: str, limit: int = 8) -> list[dict]:
    out = []
    for i, s in enumerate(kv.senses[:limit], 1):
        labels = [t for t in s["tags"] if t in LABEL_TAGS or t in SKIP_SENSE_TAGS]
        rec = {"id": f"{verb_id}_s{i}", "translations": {"en": [s["short"] or s["gloss"]]}, "cefr": None}
        note = []
        if labels:
            note.append(", ".join(labels))
        if s["short"] != s["gloss"]:
            note.append(s["gloss"])
        if note:
            rec["note"] = " · ".join(note)
        out.append(rec)
    return out
