# VerbQuest – Architecture, Data Model and Roadmap

Status: Phases 1–5 complete: typecheck clean, 43 tests passing. Phases 6–7 not started.

## 1. Architecture

Frontend-only React + TypeScript + Vite app. No backend, no auth, no paid APIs.

```
verbquest/
  data-pipeline/          Offline scripts that build the processed dataset (never bundled)
    sample/               Generator for the labelled Phase 1 sample data
    raw/                  (git-ignored) downloaded Kaikki / Wikidata / Tatoeba dumps
  docs/                   Architecture, data sources, data-quality reports
  src/
    core/                 Framework-free domain layer (no React, no JSON paths)
      types/              Verb, Topic, Progress domain types
      repositories/       VerbRepository, TopicRepository, TranslationRepository, ProgressRepository
      validation/         Runtime validators for datasets and progress
      util/               Text normalisation, dates, reflexive pronouns
    data/
      sample/             Processed JSON shipped with the app (sample in Phase 1)
      local/              JSON-backed repository implementations + DatasetSource
    persistence/          KeyValueStore (IndexedDB / memory), LocalProgressRepository, export/import
    features/             (Phase 2+) dashboard, learning-path, verb-explorer, games, revision, ...
    app/                  (Phase 2+) router, providers, layout
  tests/                  Node test runner tests for the core layer
```

Layering rule: `features/*` and `app/*` import only from `core/` (types + repository interfaces)
and receive implementations through a provider. They never import JSON files or `data/local`.

Swapping the backend later means writing e.g. `SupabaseVerbRepository implements VerbRepository`
and `SupabaseProgressRepository implements ProgressRepository`, then changing one line in the
composition root. `KeyValueStore` is the only thing that knows about IndexedDB.

State: React Context for repositories/preferences, Zustand for session state (game sessions) in Phase 2+.
Routing: React Router. Styling: Tailwind + shadcn/ui. Icons: Lucide.

## 2. Data model

See `src/core/types/`. Key points:

- `Verb` follows the spec shape (`translations`, `conjugations.praesens/praeteritum/partizipII`, `examples`, ...)
  with these extensions: `cefr` is an object `{level, confidence, provenance}` or `null`
  (never a bare guess), `senses[]` for per-sense meaning and CEFR, `translationProvenance` per language,
  `dataSources[]`, `confidence`, and `isSample`.
- Every linguistic field that may be unknown is `null`/absent. The UI must render "not available".
- `Conjugations` is partial: any tense may be missing. Konjunktiv I/II, Partizip I and Imperativ are
  reserved in the type so Wikidata data can be added without a schema change.
- Examples carry `translations: {en?, ur?, ...}`, `source`, `license`, `attribution`, `confidence`.
- Progress (`UserProgress`) is versioned (`schemaVersion`) so import/export and future cloud sync can migrate.

`Confidence` values: `verified` (checked against an authoritative source), `sourced` (imported from a
dataset, not independently checked), `needs-review`, `sample` (hand-authored placeholder).

## 3. Dataset integration approach (Phase 6)

1. Kaikki (dewiktionary JSONL): stream-parse, keep `pos == "verb"`, extract English glosses,
   forms (tags such as `present`, `preterite`, `participle`, `past`), auxiliary, reflexive/separable tags.
   Uses the German Wiktionary extract; gloss language is English. Check coverage before relying on it.
2. Wikidata lexemes (SPARQL / dump): fill forms Kaikki lacks. Cross-check where both exist; disagreements become `needs-review`.
3. Tatoeba: `deu` sentences + deu-eng links. Match sentences to verbs by lemma/known inflected forms
   (from step 1/2), not by substring. Keep per-record author/license.
4. CEFR: Goethe A1/A2/B1 word lists give provenance `goethe-wortliste`. B2–C2 get `curated` level with
   explicit lower confidence. Verbs without a source get `cefr: null`.
5. Urdu: separate translation layer keyed by verb/sense id; missing is normal.
6. Validate, write quality reports, emit compact JSON into `src/data/`.

## 4. Licensing and data-quality limitations

- Wiktionary/Kaikki: CC BY-SA 4.0 (+ GFDL). Attribution and share-alike apply to derived data.
- Wikidata lexemes: CC0.
- Tatoeba: sentences mostly CC BY 2.0 FR; some CC0. Per-record attribution must be preserved.
- Goethe-Institut word lists: copyrighted publications. Verify terms before redistributing the list;
  safest is to store only a derived level flag per verb plus provenance, not the list text.
- Kaikki parsing is heuristic; Wiktionary formatting varies, so forms can be missing or mis-tagged.
- Tatoeba sentences can contain errors, are not graded by level, and some are unnatural. Needs filtering.
- Urdu: no free structured verb dataset is known to me; coverage will be partial and needs human review.
- CEFR for B2–C2 is curated judgment, not official. It is stored as such.
- Phase 1 sample data was hand-authored. Irregular forms were entered from knowledge, regular forms
  generated by rule. All of it is labelled `sample` / `needs-review` and must be checked against
  Wiktionary or Duden before being treated as verified.

## 5. Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Config, types, repositories, 39 sample verbs, IndexedDB persistence, tests | Done (typecheck + tests pass) |
| 2 | Dashboard, Learning Path, Verb Explorer, detail page, Settings, layout | Done (typecheck + 19 tests pass) |
| 3 | Learning notes, topic structure, CEFR progression, unlocking | Done (pass a topic at its passingScore to complete it and unlock the next in path order; games in Phase 4 will feed results) |
| 4 | Meaning Match, Conjugation Challenge, Fill in the Blank | Done. Rounds of up to 10 questions; score 10/correct; XP 3/correct +5 for a perfect round; typed answers are case-insensitive and accept ae/oe/ue/ss spellings |
| 5 | XP, achievements, streaks, SRS | Done. Level L starts at 50(L-1)^2 XP. Leitner SRS: one outcome per verb per round (all answers correct = up a box, any mistake = box 0, due immediately). Stats from before Phase 5 count as due. |
| 6 | Kaikki / Wikidata / Tatoeba / CEFR pipeline, validation reports | Not started |
| 7 | Remaining games, advanced grammar, analytics, multilingual polish | Not started |

