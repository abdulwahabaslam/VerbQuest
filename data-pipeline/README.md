# Data pipeline

Builds `src/data/processed/dataset.json` (the dataset the app ships) and `docs/data-quality-report.md`.
Nothing here is bundled into the app.

## Run

Requirements: Python 3.10+ (standard library only) and `pdftotext` from Poppler (for the Goethe PDFs).

```
npm run data:fetch   # downloads ~800 MB of sources into data-pipeline/raw (git-ignored); skips files already there
npm run data:build   # ~2 min with a warm Wikidata cache, ~6 min without
```

`build_dataset.py --limit N` changes the number of shipped verbs (default 1500). `--no-wikidata` skips the
query service and uses `raw/wikidata_forms.json` if present. Rebuild after changing anything in `pipeline/` or
`content/`, then run `npm test` (`tests/dataset.test.ts` validates the output).

## What it does

1. **Kaikki** (`pipeline/kaikki.py`): English-Wiktionary German verbs with a `de-conj` table → forms, short
   English glosses, auxiliary, strong/weak class, separable prefix (from the `ab.stimmen` head-template dot),
   reflexive use (all senses reflexive → `sich …`).
2. **Goethe A1/A2/B1 lists** (`pipeline/goethe.py`): headwords extracted from the PDF layout, intersected with
   Kaikki verbs, lowest level wins. Only the level flag is stored.
3. **Tatoeba** (`pipeline/tatoeba.py`, `pipeline/examples.py`): every German sentence is matched to verbs by
   whole-token inflected forms (split separable verbs included). Matches give a frequency ranking and up to three
   examples per verb with English (and Urdu, when linked) translations and per-sentence attribution.
4. **Selection**: all Goethe-levelled verbs and hand-topic verbs, then the most frequent others up to the limit.
   Forms that are also adjectives/adverbs/function words (`pipeline/nonverbs.py`) and each verb's single most
   frequent form are not counted, so homographs (heute/heuen) do not inflate the ranking.
5. **Wikidata** (`pipeline/wikidata.py`): Präsens, Präteritum and Partizip II are compared with Wikidata lexemes.
   Disagreements mark the verb `needs-review` and add a grammar note; they are never resolved automatically.
6. **Urdu** (`pipeline/urdu.py`): Urdu Wiktionary verbs joined through identical English glosses, marked
   `needs-review`.
7. **Topics**: `content/topics.json` (hand-authored, ids must not change because saved progress uses them) plus
   generated topics per level: separable, irregular, regular, 10 verbs each, most frequent first.

`sample/build_sample_verbs.py` generates the old hand-authored sample, which the tests still use.
