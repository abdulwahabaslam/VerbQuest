#!/usr/bin/env python3
"""Builds the processed VerbQuest dataset (src/data/processed/dataset.json) and the
data-quality report (docs/data-quality-report.md) from the sources in data-pipeline/raw.

Run data-pipeline/fetch_sources.py first. Requires Python 3.10+ and pdftotext (Poppler).

    python data-pipeline/build_dataset.py [--limit 1500] [--no-wikidata]
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pipeline import goethe, kaikki, nonverbs, tatoeba, urdu, wikidata  # noqa: E402
from pipeline.common import CONTENT, OUT_DATASET, OUT_REPORT, PERSONS, RAW  # noqa: E402
from pipeline.examples import Candidate, ExamplePicker, classify, score, sentence_words  # noqa: E402

LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"]
# Prefixes used to link a verb to its base verb (ankommen -> kommen, verstehen -> stehen).
PREFIXES = sorted({
    "ab", "an", "auf", "aus", "bei", "dar", "durch", "ein", "fern", "fest", "fort", "her", "herein", "heraus",
    "hin", "hinaus", "los", "mit", "nach", "vor", "vorbei", "weg", "weiter", "wieder", "zu", "zurück", "zusammen",
    "be", "emp", "ent", "er", "ge", "miss", "ver", "zer", "über", "unter", "um",
}, key=len, reverse=True)
TOPIC_CHUNK = 10


def file_date(path: Path) -> str:
    return datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).date().isoformat()


def verb_id(infinitive: str) -> str:
    return "verb_" + infinitive


def match_sentences(verbs: dict, deu: dict, en_links: dict, eng: dict, nonverb_words: set[str]):
    """Frequency per verb (all sentences) and example candidates (sentences with English)."""
    matcher = tatoeba.Matcher(verbs, nonverb_words)
    by_form: dict[str, Counter] = {}
    picker = ExamplePicker()
    aux_present = {f for v in ("haben", "sein") if v in verbs for f in verbs[v].conjugations.get("praesens", {}).values()}
    aux_past = {f for v in ("haben", "sein") if v in verbs for f in verbs[v].conjugations.get("praeteritum", {}).values()}
    for n, s in enumerate(deu.values(), 1):
        matches = matcher.match(s.text)
        if not matches:
            continue
        for m in matches:
            if not m.homograph:  # heute/heuen, letzte/letzen: do not count towards frequency
                by_form.setdefault(m.verb, Counter())[" ".join(m.focus).lower()] += 1 / m.shared
        if not any(e in eng for e in en_links.get(s.id, [])):
            continue
        words = sentence_words(s.text)
        if not 3 <= len(words) <= 14:
            continue
        for m in matches:
            tense, person = classify(m, words, aux_present, aux_past)
            picker.offer(m.verb, Candidate(score(tense, person, len(words), s.text, m.shared + m.homograph), s.id, m.focus, tense, person))
        if n % 200000 == 0:
            print(f"  tatoeba: {n} sentences matched")
    # Robust frequency: drop each verb's single most frequent form, so a verb whose only
    # "hits" are a homograph (heuen/heute, fasen/fast, währen/während) does not rank high.
    freq: Counter = Counter()
    for verb, forms in by_form.items():
        freq[verb] = round(sum(forms.values()) - max(forms.values()))
    return freq, picker


def select(verbs: dict, levels: dict, freq: Counter, hand_verbs: set, limit: int) -> list[str]:
    usable = {w for w, kv in verbs.items()
              if "praesens" in kv.conjugations and kaikki.english_translations(kv)}
    chosen = [w for w in verbs if (w in levels or w in hand_verbs) and w in usable]
    rest = sorted((w for w in usable if w not in set(chosen) and freq[w] >= 3), key=lambda w: (-freq[w], w))
    chosen += rest[: max(0, limit - len(chosen))]
    rank = {lv: i for i, lv in enumerate(LEVELS)}
    return sorted(chosen, key=lambda w: (rank.get(levels.get(w, ""), 99), -freq[w], w))


def related_ids(selected: list[str], verbs: dict) -> dict[str, list[str]]:
    sel = set(selected)
    rel: dict[str, set[str]] = {w: set() for w in selected}
    for w in selected:
        prefix = verbs[w].separable_prefix
        candidates = [prefix] if prefix else []
        candidates += [p for p in PREFIXES if w.startswith(p)]
        for p in candidates:
            base = w[len(p):]
            if len(base) >= 4 and base in sel and base != w:
                rel[w].add(base)
                rel[base].add(w)
                break
    return {w: sorted(verb_id(r) for r in rs)[:8] for w, rs in rel.items()}


def build_examples(word: str, picker: ExamplePicker, deu, en_links, eng, ur_links, urd) -> list[dict]:
    out = []
    for c in picker.best(word):
        s = deu[c.sentence_id]
        en_id = min(e for e in en_links[s.id] if e in eng)
        en = eng[en_id]
        translations = {"en": en.text}
        attribution = f"Tatoeba #{s.id} by {s.user or 'unknown'}; English #{en.id} by {en.user or 'unknown'}"
        ur_ids = [u for u in ur_links.get(s.id, []) if u in urd]
        if ur_ids:
            ur = urd[min(ur_ids)]
            translations["ur"] = ur.text
            attribution += f"; Urdu #{ur.id} by {ur.user or 'unknown'}"
        out.append({
            "id": f"ex_{word}_{s.id}",
            "de": s.text,
            "translations": translations,
            "focusForms": c.focus,
            "tense": c.tense,
            "person": c.person,
            "source": "Tatoeba",
            "license": tatoeba.LICENSE,
            "attribution": attribution,
            "confidence": "sourced",
        })
    return out


def build_verb(word, kv, level, examples, urdu_glosses, wd_result, related, dates) -> dict:
    vid = verb_id(word)
    english = kaikki.english_translations(kv)
    conj = dict(kv.conjugations)
    notes = []
    review_reasons = []
    sources = [{**kaikki.SOURCE, "retrievedAt": dates["kaikki"]}]

    if wd_result is not None:
        sources.append({**wikidata.SOURCE, "retrievedAt": dates["wikidata"],
                        "note": f"{wd_result['checked']} forms cross-checked"
                                + (f"; filled {', '.join(wd_result['fill'])}" if wd_result["fill"] else "")})
        for key, table in wd_result["fill"].items():
            conj[key] = table
        if wd_result["conflicts"]:
            review_reasons.append("Wiktionary and Wikidata disagree on some forms")
            notes.append("Sources disagree on some forms (" + "; ".join(wd_result["conflicts"][:3])
                         + "). Both may be valid variants; check a dictionary.")

    translations = {"en": english}
    provenance = {"en": {"source": kaikki.SOURCE["name"], "confidence": "sourced"}}
    if urdu_glosses:
        translations["ur"] = urdu_glosses
        provenance["ur"] = {"source": "Urdu Wiktionary entries matched by English gloss (needs native review)", "confidence": "needs-review"}
        sources.append({**urdu.SOURCE, "retrievedAt": dates["urdu"]})

    cefr = None
    if level:
        cefr = {"level": level, "confidence": "sourced", "provenance": goethe.PROVENANCE}
        sources.append({"name": "Goethe-Institut Wortliste (level flag only)", "url": goethe.LISTS[level][1],
                        "license": "© Goethe-Institut; only a derived level flag is stored", "retrievedAt": dates["goethe"]})
    if examples:
        sources.append({**tatoeba.SOURCE, "retrievedAt": dates["tatoeba"]})

    is_separable: bool | None = bool(kv.separable_prefix)
    prefix = kv.separable_prefix
    if kv.separable_conflict:
        is_separable, prefix = None, None
        notes.append("This verb has both separable and inseparable uses, usually with different meanings and stress. "
                     "The forms shown are for the first entry in Wiktionary.")
        review_reasons.append("separable and inseparable variants")
    if kv.reflexive == "sometimes":
        notes.append(f"Also used reflexively (sich {word}) in some meanings; see the senses list.")
    if kv.auxiliary == "haben_or_sein":
        notes.append("Takes haben or sein in the Perfekt, depending on meaning or region.")
    if "praeteritum" not in conj:
        review_reasons.append("Präteritum missing")

    return {
        "id": vid,
        "infinitive": f"sich {word}" if kv.reflexive == "always" else word,
        "translations": translations,
        "translationProvenance": provenance,
        "cefr": cefr,
        "verbType": kaikki.verb_type(kv),
        "auxiliaryVerb": kv.auxiliary,
        "isSeparable": is_separable,
        "separablePrefix": prefix,
        "isReflexive": kv.reflexive == "always",
        "conjugations": conj,
        "senses": kaikki.sense_records(kv, vid),
        "examples": examples,
        "grammarNotes": [{"id": f"{vid}_n{i}", "text": {"en": t}} for i, t in enumerate(notes, 1)],
        "expressions": [],
        "relatedVerbIds": related,
        "dataSources": sources,
        "confidence": "needs-review" if review_reasons else "sourced",
        "isSample": False,
    }, review_reasons


def build_topics(hand_topics: list[dict], records: list[dict], freq: Counter) -> tuple[list[dict], list[str]]:
    ids = {r["id"] for r in records}
    warnings = []
    topics = []
    covered: set[str] = set()
    max_order: Counter = Counter()
    for t in hand_topics:
        missing = [v for v in t["verbIds"] if v not in ids]
        if missing:
            warnings.append(f"topic {t['id']}: dropped missing verbs {missing}")
        topic = {**t, "verbIds": [v for v in t["verbIds"] if v in ids]}
        topics.append(topic)
        covered.update(topic["verbIds"])
        max_order[t["level"]] = max(max_order[t["level"]], t["order"])

    notes_by_topic = {t["id"]: t.get("notes") for t in hand_topics}
    group_notes = {"separable": notes_by_topic.get("a2-separable-verbs"),
                   "irregular": notes_by_topic.get("a1-irregular-verbs"),
                   "regular": notes_by_topic.get("a1-regular-verbs")}
    groups = [
        ("separable", "Separable verbs", "Verbs whose prefix moves to the end of the clause.",
         lambda r: r["isSeparable"] is True),
        ("irregular", "Irregular verbs", "Verbs with stem changes; learn their key forms together.",
         lambda r: r["verbType"] in ("irregular", "mixed", "modal", "auxiliary")),
        ("regular", "Regular verbs", "Verbs that follow the regular pattern.", lambda r: True),
    ]
    for level in ("A1", "A2", "B1"):
        pool = [r for r in records if r["cefr"] and r["cefr"]["level"] == level and r["id"] not in covered]
        pool.sort(key=lambda r: (-freq[r["id"][5:]], r["id"]))
        order = max_order[level]
        for key, title, desc, pred in groups:
            members = [r for r in pool if pred(r)]
            pool = [r for r in pool if not pred(r)]
            chunks = [members[i:i + TOPIC_CHUNK] for i in range(0, len(members), TOPIC_CHUNK)]
            if len(chunks) > 1 and len(chunks[-1]) < 4:  # fold a tiny last chunk into the previous one
                chunks[-2].extend(chunks.pop())
            for n, chunk in enumerate(chunks, 1):
                order += 1
                suffix = f" · set {n}" if len(chunks) > 1 else ""
                extra = {"notes": group_notes[key]} if group_notes.get(key) else {}
                topics.append({
                    "id": f"{level.lower()}-{key}-{n}",
                    "level": level,
                    "order": order,
                    "title": f"{title}{suffix}",
                    "description": f"{desc} Most frequent first.",
                    "verbIds": [r["id"] for r in chunk],
                    "estimatedMinutes": max(10, round(len(chunk) * 1.5)),
                    "passingScore": 0.8,
                    **extra,
                })
    return topics, warnings


def write_report(stats: dict, records: list[dict], reviews: dict, wd_conflicts: dict, topic_warnings: list[str]) -> None:
    n = len(records)

    def pct(k: int) -> str:
        return f"{k} ({k * 100 // max(n, 1)}%)"

    cov = Counter()
    for r in records:
        c = r["conjugations"]
        cov["praesens"] += bool(c.get("praesens"))
        cov["praeteritum"] += bool(c.get("praeteritum"))
        cov["partizipII"] += bool(c.get("partizipII"))
        cov["konjunktivII"] += bool(c.get("konjunktivII"))
        cov["imperativ"] += bool(c.get("imperativ"))
        cov["aux"] += r["auxiliaryVerb"] is not None
        cov["type"] += r["verbType"] is not None
        cov["en"] += bool(r["translations"].get("en"))
        cov["ur"] += bool(r["translations"].get("ur"))
        cov["examples"] += bool(r["examples"])
        cov["examples3"] += len(r["examples"]) >= 3
        cov["cefr"] += r["cefr"] is not None
        cov["review"] += r["confidence"] == "needs-review"
    levels = Counter(r["cefr"]["level"] if r["cefr"] else "none" for r in records)
    types = Counter(r["verbType"] or "unknown" for r in records)

    lines = [
        "# Data-quality report",
        "",
        f"Generated by `data-pipeline/build_dataset.py` on {stats['generatedAt']}. Dataset `{stats['datasetId']}`.",
        "This file is regenerated on every build; edit the pipeline, not this file.",
        "",
        "## Sources",
        "",
        "| Source | Retrieved | Use | License |",
        "|---|---|---|---|",
        f"| Wiktionary (English) German verbs via Kaikki.org | {stats['dates']['kaikki']} | forms, glosses, auxiliary, separability | CC BY-SA 4.0 / GFDL |",
        f"| Wikidata lexemes | {stats['dates']['wikidata']} | cross-check and gap-fill of Präsens, Präteritum, Partizip II | CC0 |",
        f"| Tatoeba (deu, eng, urd + links) | {stats['dates']['tatoeba']} | example sentences, frequency ranking | CC BY 2.0 FR (per-sentence attribution kept) |",
        f"| Goethe-Institut A1/A2/B1 Wortlisten | {stats['dates']['goethe']} | CEFR level flag only | © Goethe-Institut; list text not stored |",
        f"| Wiktionary (English) Urdu verbs via Kaikki.org | {stats['dates']['urdu']} | Urdu glosses via English gloss match | CC BY-SA 4.0 / GFDL |",
        "",
        "## Selection",
        "",
        f"- German verbs with a conjugation table in Kaikki: {stats['kaikki_verbs']}",
        f"- Goethe headword candidates: {stats['goethe_candidates']}; matched to Kaikki verbs: {stats['goethe_matched']}",
        f"- Tatoeba German sentences scanned: {stats['sentences']}; with an English translation: {stats['sentences_en']}",
        f"- Shipped verbs: {n} (all Goethe-levelled and hand-topic verbs, then the most frequent others in Tatoeba, up to the limit of {stats['limit']})",
        "",
        "## Coverage",
        "",
        "| Field | Verbs |",
        "|---|---|",
        f"| English translation | {pct(cov['en'])} |",
        f"| Präsens table | {pct(cov['praesens'])} |",
        f"| Präteritum table | {pct(cov['praeteritum'])} |",
        f"| Partizip II | {pct(cov['partizipII'])} |",
        f"| Konjunktiv II table | {pct(cov['konjunktivII'])} |",
        f"| Imperativ | {pct(cov['imperativ'])} |",
        f"| Auxiliary verb | {pct(cov['aux'])} |",
        f"| Verb type | {pct(cov['type'])} |",
        f"| At least one example | {pct(cov['examples'])} |",
        f"| Three examples | {pct(cov['examples3'])} |",
        f"| Urdu gloss (needs review) | {pct(cov['ur'])} |",
        f"| CEFR level | {pct(cov['cefr'])} |",
        f"| Marked needs-review | {pct(cov['review'])} |",
        "",
        "CEFR levels: " + ", ".join(f"{k} {levels[k]}" for k in LEVELS + ["none"] if levels[k]) + ".",
        "",
        "Verb types: " + ", ".join(f"{k} {v}" for k, v in types.most_common()) + ".",
        "",
        "## Wikidata cross-check",
        "",
        f"- Lemmas found in Wikidata: {stats['wd_found']} of {n}",
        f"- Forms compared: {stats['wd_checked']}; disagreements: {stats['wd_conflict_forms']} in {len(wd_conflicts)} verbs",
        f"- Tables or participles filled from Wikidata: {stats['wd_filled']}",
        "",
        "A form agrees when Wikidata has any of the variants Wiktionary lists. Disagreements are not resolved",
        "automatically: the verb is marked `needs-review` and gets a grammar note. They include genuine double forms",
        "(backen: backte/buk), errors on either side (an upstream Wiktionary template error in abstimmen; `ametest` in",
        "Wikidata for atmen) and archaic variants.",
        "",
    ]
    if wd_conflicts:
        lines += ["<details><summary>Disagreements (first 60 verbs)</summary>", ""]
        for w in sorted(wd_conflicts)[:60]:
            lines.append(f"- **{w}**: " + "; ".join(wd_conflicts[w][:4]))
        lines += ["", "</details>", ""]
    lines += [
        "## Verbs marked needs-review",
        "",
        "Reasons: " + ", ".join(f"{k} ({v})" for k, v in Counter(r for rs in reviews.values() for r in rs).most_common()) + "."
        if reviews else "None.",
        "",
        "## Known limitations",
        "",
        "- Glosses follow Wiktionary's sense order, which is not always the most common meaning first (e.g. `freuen` lists",
        "  'to gladden' before reflexive 'sich freuen: to be glad'). Games use the first gloss.",
        "- A verb is `sich …` only when every Wiktionary sense is reflexive; partly reflexive verbs get a grammar note.",
        "- Verbs with separable and inseparable variants (übersetzen, umfahren …) keep the first entry's forms and",
        "  `isSeparable: null`.",
        "- Konjunktiv II is absent for most weak verbs because Wiktionary marks it rare; it equals the Präteritum.",
        "- Example sentences are matched automatically by inflected form. Tense and person are filled only when the",
        "  form settles them; homographs can still produce a wrong match. Tatoeba sentences are not graded by level.",
        "- CEFR comes only from the Goethe A1–B1 lists. No B2–C2 levels are assigned; those verbs have `cefr: null`.",
        "- Urdu glosses join two Wiktionaries through English and must be reviewed by a native speaker.",
        "",
    ]
    if topic_warnings:
        lines += ["## Topic warnings", ""] + [f"- {w}" for w in topic_warnings] + [""]
    OUT_REPORT.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=1500)
    ap.add_argument("--no-wikidata", action="store_true", help="skip the Wikidata query (uses the cache if present)")
    args = ap.parse_args()

    print("kaikki: parsing German verbs")
    verbs = kaikki.parse(RAW / "german-verbs.jsonl")
    print(f"  {len(verbs)} verbs with tables")

    print("goethe: reading word lists")
    candidates = goethe.load_levels(RAW)
    levels = {w: lv for w, lv in candidates.items() if w in verbs}
    print(f"  {len(levels)} levelled verbs")

    hand_topics = json.loads((CONTENT / "topics.json").read_text(encoding="utf-8"))
    hand_verbs = {v[5:] for t in hand_topics for v in t["verbIds"]}

    print("tatoeba: loading sentences")
    deu = tatoeba.load_sentences(RAW / "deu_sentences_detailed.tsv.bz2")
    en_links = tatoeba.load_links(RAW / "deu-eng_links.tsv.bz2")
    eng = tatoeba.load_sentences(RAW / "eng_sentences_detailed.tsv.bz2")
    ur_links = tatoeba.load_links(RAW / "deu-urd_links.tsv.bz2")
    urd = tatoeba.load_sentences(RAW / "urd_sentences_detailed.tsv.bz2")
    print(f"  {len(deu)} German sentences, {len(en_links)} with English links")
    print("nonverbs: loading adjective/adverb/function-word forms")
    nonverb_words = nonverbs.load(RAW)
    print(f"  {len(nonverb_words)} words")
    freq, picker = match_sentences(verbs, deu, en_links, eng, nonverb_words)

    selected = select(verbs, levels, freq, hand_verbs, args.limit)
    print(f"selected {len(selected)} verbs")

    wd_cache = RAW / "wikidata_forms.json"
    wd_data: dict = {}
    if not args.no_wikidata:
        print("wikidata: fetching lexemes")
        wd_data = wikidata.fetch(selected, wd_cache)
    elif wd_cache.exists():
        wd_data = json.loads(wd_cache.read_text(encoding="utf-8"))

    print("urdu: building gloss index")
    ur_index = urdu.load_index(RAW / "urdu-verbs.jsonl")

    dates = {
        "kaikki": file_date(RAW / "german-verbs.jsonl"),
        "tatoeba": file_date(RAW / "deu_sentences_detailed.tsv.bz2"),
        "goethe": file_date(RAW / goethe.LISTS["A1"][0]),
        "urdu": file_date(RAW / "urdu-verbs.jsonl"),
        "wikidata": file_date(wd_cache) if wd_cache.exists() else "not fetched",
    }
    related = related_ids(selected, verbs)
    records, reviews, wd_conflicts = [], {}, {}
    wd_stats = Counter()
    for w in selected:
        kv = verbs[w]
        rows = wd_data.get(w)
        wd_result = wikidata.compare(kv.conjugations, rows, kv.separable_prefix, kv.variants) if rows else None
        if wd_result:
            wd_stats["found"] += 1
            wd_stats["checked"] += wd_result["checked"]
            wd_stats["conflict_forms"] += len(wd_result["conflicts"])
            wd_stats["filled"] += len(wd_result["fill"])
            if wd_result["conflicts"]:
                wd_conflicts[w] = wd_result["conflicts"]
        examples = build_examples(w, picker, deu, en_links, eng, ur_links, urd)
        english = kaikki.english_translations(kv)
        record, reasons = build_verb(w, kv, levels.get(w), examples, urdu.lookup(ur_index, english), wd_result,
                                     related[w], dates)
        records.append(record)
        if reasons:
            reviews[w] = reasons

    topics, topic_warnings = build_topics(hand_topics, records, freq)
    now = datetime.now(timezone.utc)
    dataset_id = f"verbquest-{now:%Y%m%d}"
    dataset = {
        "meta": {
            "datasetId": dataset_id,
            "generatedAt": now.isoformat(timespec="seconds"),
            "isSample": False,
            "description": "German verbs from Wiktionary (via Kaikki.org), cross-checked with Wikidata, with Tatoeba "
                           "example sentences and Goethe-Institut A1–B1 level flags. See docs/data-quality-report.md.",
            "warnings": [
                "Forms and glosses are sourced from Wiktionary and not independently verified.",
                "CEFR levels exist only for verbs on the Goethe A1–B1 lists; other verbs are unclassified.",
                "Urdu glosses are matched through English and need native review.",
                "Example sentences are matched to verbs automatically.",
                "Topic objectives and learning notes are hand-written and not reviewed by a teacher.",
            ],
        },
        "verbs": records,
        "topics": topics,
    }
    OUT_DATASET.parent.mkdir(parents=True, exist_ok=True)
    OUT_DATASET.write_text(json.dumps(dataset, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

    stats = {
        "generatedAt": dataset["meta"]["generatedAt"], "datasetId": dataset_id, "dates": dates,
        "kaikki_verbs": len(verbs), "goethe_candidates": len(candidates), "goethe_matched": len(levels),
        "sentences": len(deu), "sentences_en": sum(1 for s in deu if s in en_links), "limit": args.limit,
        "wd_found": wd_stats["found"], "wd_checked": wd_stats["checked"],
        "wd_conflict_forms": wd_stats["conflict_forms"], "wd_filled": wd_stats["filled"],
    }
    write_report(stats, records, reviews, wd_conflicts, topic_warnings)
    size = OUT_DATASET.stat().st_size
    print(f"wrote {OUT_DATASET} ({size / 1e6:.1f} MB): {len(records)} verbs, {len(topics)} topics")
    print(f"wrote {OUT_REPORT}")


if __name__ == "__main__":
    main()
