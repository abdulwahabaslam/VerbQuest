# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

VerbQuest: gamified German verb learning. Frontend-only React 19 + TypeScript + Vite + Tailwind, with local persistence (IndexedDB). It has no backend, no auth and no paid APIs. `docs/ARCHITECTURE.md` holds the data model, the dataset pipeline, licensing limits and the roadmap. Phases 1–6 are done; Phase 7 has not started. Update the status in `README.md` and `docs/ARCHITECTURE.md` when a phase changes.

## Commands

```
npm run typecheck   # two passes: tsconfig.core.json (core/data/persistence, no DOM types) then tsconfig.json (whole app)
npm test            # node:test via tsx, runs tests/*.test.ts and tests/*.test.tsx
npm run dev         # Vite dev server
npm run build       # tsc -b && vite build
npm run data:fetch  # downloads dataset sources (~800 MB) into data-pipeline/raw (git-ignored)
npm run data:build  # rebuilds src/data/processed/dataset.json + docs/data-quality-report.md (Python stdlib + pdftotext)
npm run data:sample # regenerates the hand-authored src/data/sample/dataset.sample.json
```

Run a single test file: `npx tsx --test tests/games.test.ts`. Filter by test name: `npx tsx --test --test-name-pattern="pattern" tests/games.test.ts`.

Tests use Node's built-in runner (`node:test` + `node:assert/strict`), not Jest or Vitest. `tests/ui.test.tsx` builds a JSDOM by hand before it dynamically imports React Testing Library and the app. Because `tests/` is outside `tsconfig.json`, tsx uses the classic JSX transform there, so UI test files must `import React`. UI tests render `App` inside `MemoryRouter` with `createRepositories(source, new MemoryStore())`. All tests except `tests/dataset.test.ts` pin the small sample dataset, so they don't change when the real dataset is rebuilt; `dataset.test.ts` validates the processed dataset and must pass after every rebuild.

## Architecture

Layering, which must be kept:
- `src/core/` is framework-free: domain types, repository interfaces (`VerbRepository`, `TopicRepository`, `TranslationRepository`, `ProgressRepository`), validators, pure game engine (`core/games`: question generation, session state machine, seeded random) and progression logic (`core/progress`: XP levels, achievements, Leitner SRS). It is typechecked separately with no DOM/React types, so keep React out of it.
- `src/data/local/` holds the JSON-backed repository implementations over a `DatasetStore`. Only `bundledDatasetSource.ts` knows where the dataset JSON lives (it dynamically imports `src/data/processed/dataset.json`).
- `src/persistence/` defines `KeyValueStore`, the only abstraction over IndexedDB (`IndexedDbStore`, plus `MemoryStore` for tests). It also has `LocalProgressRepository` (serialised writes, streaks, XP) and the versioned JSON export/import.
- `src/data/index.ts` `createRepositories()` and `src/main.tsx` are the composition root. They are the only places that choose concrete implementations.
- `src/features/*` and `src/app/*` import only from `core/` (types and interfaces). They get implementations through `ServicesProvider` / `useRepositories()`, and progress through `ProgressProvider` / `useProgress()` (in `src/app/providers.tsx`). They must never import JSON files or `data/local`.

Game flow: `core/games` builds the questions and drives the session. `features/games/GamePage.tsx` renders it. The finished `GameResult` is written to progress (XP, streak, per-verb stats, SRS box, topic completion/unlocking). Gameplay rules (round size, XP formula, level curve `50(L-1)^2`, SRS intervals, answer normalisation) are listed in the roadmap table of `docs/ARCHITECTURE.md`.

## Dataset pipeline

`data-pipeline/build_dataset.py` (modules in `data-pipeline/pipeline/`, overview in `data-pipeline/README.md`) generates `src/data/processed/dataset.json`. Never hand-edit that file or `docs/data-quality-report.md`; change the pipeline or `data-pipeline/content/topics.json` and rebuild. Sources: Kaikki (English-Wiktionary German verbs) for forms and glosses, Goethe A1–B1 PDFs for CEFR, Tatoeba for examples and frequency, Wikidata for cross-checking, Kaikki Urdu entries for Urdu. Wikidata results are cached in `data-pipeline/raw/wikidata_forms.json`; `--no-wikidata` reuses the cache.

Verb ids are `verb_<infinitive>` and hand-authored topic ids are fixed: saved user progress refers to both, so don't rename them.

## Data rules

- Unknown linguistic fields are `null` or absent, never guessed. The UI must show "not available". `cefr` is either `{level, confidence, provenance}` or `null`.
- Every record carries a `confidence` (`verified` | `sourced` | `needs-review` | `sample`). Processed verbs are `sourced`, or `needs-review` when sources disagree; nothing is `verified`. Urdu glosses are always `needs-review`. The sample dataset is all `sample`.
- The Goethe word lists are copyrighted: store only the derived level flag, never list text.
- `UserProgress` has a `schemaVersion`. Changing its shape means handling migration in import/export.
- `data-pipeline/raw/` (downloaded dumps) is git-ignored and never bundled. The processed dataset is CC BY-SA 4.0 (Wiktionary-derived); Tatoeba examples keep per-sentence attribution. Details in `docs/ARCHITECTURE.md` §4.
