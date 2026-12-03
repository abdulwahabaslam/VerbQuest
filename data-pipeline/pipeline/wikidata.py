"""Wikidata lexemes (CC0): cross-check and gap-fill Präsens, Präteritum and Partizip II.

Results are cached in raw/wikidata_forms.json so rebuilding does not hit the query service.
"""
from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

from .common import PERSONS

SOURCE = {"name": "Wikidata lexemes", "url": "https://www.wikidata.org/wiki/Wikidata:Lexicographical_data", "license": "CC0 1.0"}
ENDPOINT = "https://query.wikidata.org/sparql"
USER_AGENT = "verbquest-data-pipeline/0.1 (offline dataset build)"

F = {
    "sg": "Q110786", "pl": "Q146786", "1": "Q21714344", "2": "Q51929049", "3": "Q51929074",
    "present": "Q192613", "preterite": "Q442485", "indicative": "Q682111", "pp": "Q12717679",
}
PERSON_FEATS = {
    "ich": ("1", "sg"), "du": ("2", "sg"), "er_sie_es": ("3", "sg"),
    "wir": ("1", "pl"), "ihr": ("2", "pl"), "sie_Sie": ("3", "pl"),
}

QUERY = """SELECT ?lemma ?rep (GROUP_CONCAT(DISTINCT STRAFTER(STR(?feat), "entity/"); separator="|") AS ?ids) WHERE {
  VALUES ?lemma { %s }
  ?l dct:language wd:Q188; wikibase:lexicalCategory wd:Q24905; wikibase:lemma ?lemma; ontolex:lexicalForm ?form .
  ?form ontolex:representation ?rep; wikibase:grammaticalFeature ?feat .
} GROUP BY ?l ?lemma ?form ?rep"""


def _run(query: str) -> list[dict]:
    url = ENDPOINT + "?" + urllib.parse.urlencode({"query": query, "format": "json"})
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return json.load(resp)["results"]["bindings"]
        except Exception as exc:  # noqa: BLE001 - retried, then re-raised
            if attempt == 3:
                raise
            print(f"  wikidata: retry after {exc}")
            time.sleep(5 * (attempt + 1))
    return []


def fetch(lemmas: list[str], cache: Path, batch: int = 60) -> dict[str, list[dict]]:
    """{lemma: [{rep, ids:[...]}]} for lemmas not yet cached; returns the whole cache."""
    data: dict[str, list[dict]] = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {}
    todo = [l for l in lemmas if l not in data]
    for start in range(0, len(todo), batch):
        chunk = todo[start:start + batch]
        values = " ".join(json.dumps(l, ensure_ascii=False) + "@de" for l in chunk)
        rows = _run(QUERY % values)
        for l in chunk:
            data.setdefault(l, [])
        for r in rows:
            data[r["lemma"]["value"]].append({"rep": r["rep"]["value"], "ids": r["ids"]["value"].split("|")})
        print(f"  wikidata: {min(start + batch, len(todo))}/{len(todo)} lemmas")
        cache.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        time.sleep(1)
    return data


def paradigm(rows: list[dict]) -> dict:
    """{'praesens': {person: {forms}}, 'praeteritum': ..., 'partizipII': {forms}}"""
    out: dict = {"praesens": {}, "praeteritum": {}, "partizipII": set()}
    for r in rows:
        ids = set(r["ids"])
        if F["pp"] in ids:
            out["partizipII"].add(r["rep"])
            continue
        if F["indicative"] not in ids:
            continue
        tense = "praesens" if F["present"] in ids else "praeteritum" if F["preterite"] in ids else None
        if not tense:
            continue
        for person, (p, n) in PERSON_FEATS.items():
            if F[p] in ids and F[n] in ids:
                out[tense].setdefault(person, set()).add(r["rep"])
    return out


def _same(kaikki_form: str, wd_forms: set[str], prefix: str | None) -> bool:
    if kaikki_form in wd_forms:
        return True
    if prefix and kaikki_form.endswith(" " + prefix):
        compact = prefix + kaikki_form[: -len(prefix) - 1]
        return compact in wd_forms
    return False


def compare(conj: dict, rows: list[dict], prefix: str | None, variants: dict | None = None) -> dict:
    """Returns {'checked': n, 'conflicts': [...], 'fill': {tense: table}}."""
    wd = paradigm(rows)
    result = {"checked": 0, "conflicts": [], "fill": {}}
    for tense in ("praesens", "praeteritum"):
        table = conj.get(tense)
        wd_table = wd[tense]
        if table:
            for person in PERSONS:
                forms = wd_table.get(person)
                if not forms:
                    continue
                result["checked"] += 1
                listed = (variants or {}).get((tense, person)) or {table[person]}
                if not any(_same(v, forms, prefix) for v in listed):
                    result["conflicts"].append(f"{tense} {person}: Wiktionary '{table[person]}' vs Wikidata '{'/'.join(sorted(forms))}'")
        elif all(wd_table.get(p) for p in PERSONS) and not prefix:
            result["fill"][tense] = {p: sorted(wd_table[p])[0] for p in PERSONS}
    pp = conj.get("partizipII")
    if pp and wd["partizipII"]:
        result["checked"] += 1
        if pp not in wd["partizipII"]:
            result["conflicts"].append(f"partizipII: Wiktionary '{pp}' vs Wikidata '{'/'.join(sorted(wd['partizipII']))}'")
    elif not pp and len(wd["partizipII"]) == 1:
        result["fill"]["partizipII"] = next(iter(wd["partizipII"]))
    return result
