# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

VerbQuest: gamified German verb learning. React 19 + TypeScript + Vite + Tailwind, local-first with IndexedDB and no paid APIs. Optional Supabase accounts (email + password) sync progress across devices; without `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` the app is local-only and hides account UI. The only server code is `api/delete-account.ts` (a Vercel function). `docs/ARCHITECTURE.md` holds the data model, the dataset pipeline, accounts and sync (§6), licensing limits and the roadmap. Phases 1–6 and accounts are done; Phase 7 has not started. Update the status in `README.md` and `docs/ARCHITECTURE.md` when a phase changes.

## Commands

```
npm run typecheck   # three passes: tsconfig.core.json (core/data/persistence, no DOM types), tsconfig.json (whole app), tsconfig.api.json (api/, Node types)
npm test            # node:test via tsx, runs tests/*.test.ts and tests/*.test.tsx
npm run dev         # Vite dev server
npm run build       # tsc -b && vite build
npm run data:fetch  # downloads dataset sources (~800 MB) into data-pipeline/raw (git-ignored)
npm run data:build  # rebuilds src/data/processed/dataset.json + docs/data-quality-report.md (Python stdlib + pdftotext)
npm run data:sample # regenerates the hand-authored src/data/sample/dataset.sample.json
npm run data:split  # derives src/data/generated/dataset-{index,details}.json from dataset.json (runs before dev/build)
```

Run a single test file: `npx tsx --test tests/games.test.ts`. Filter by test name: `npx tsx --test --test-name-pattern="pattern" tests/games.test.ts`.

Tests use Node's built-in runner (`node:test` + `node:assert/strict`), not Jest or Vitest. `tests/ui.test.tsx` builds a JSDOM by hand before it dynamically imports React Testing Library and the app. Because `tests/` is outside `tsconfig.json`, tsx uses the classic JSX transform there, so UI test files must `import React`. UI tests render `App` inside `MemoryRouter` with `createRepositories(source, new MemoryStore())`. Supabase is never called in tests: `tests/helpers/fakeSupabase.ts` fakes the table client (RLS-like visibility, offline, concurrent writes), and `SupabaseProgressRepository` tests use fake timers and `repo.idle()`. All tests except `tests/dataset.test.ts` pin the small sample dataset, so they don't change when the real dataset is rebuilt; `dataset.test.ts` validates the processed dataset and must pass after every rebuild.

## Architecture

Layering, which must be kept:
- `src/core/` is framework-free: domain types, repository interfaces (`VerbRepository`, `TopicRepository`, `TranslationRepository`, `ProgressRepository`), validators, pure game engine (`core/games`: question generation, session state machine, seeded random) and progression logic (`core/progress`: XP levels, achievements, Leitner SRS). It is typechecked separately with no DOM/React types, so keep React out of it.
- `src/data/local/` holds the JSON-backed repository implementations over a `DatasetStore`. Only `bundledDatasetSource.ts` knows where the dataset JSON lives: it fetches `src/data/generated/dataset-index.json` (topics + verb summaries, needed by every page) and, only when full verbs are asked for, `dataset-details.json`. Both are derived from `processed/dataset.json` by `scripts/split-dataset.ts` (git-ignored, never hand-edited) via `splitDataset`/`joinDataset` in `core/types/dataset.ts`. `VerbRepository` returns `VerbSummary` (`VERB_SUMMARY_FIELDS`) from `getVerbSummaries`, `getVerbSummariesByTopic` and `searchVerbs`; methods returning full `Verb`s load the details, so use them only where conjugations, examples or notes are shown. A `DatasetSource` without `loadIndex` (tests) derives the index from `load()`.
- `src/persistence/` defines `KeyValueStore`, the only abstraction over IndexedDB (`IndexedDbStore`, plus `MemoryStore` for tests). It also has `LocalProgressRepository` (serialised writes, streaks, XP) and the versioned JSON export/import.
- `src/data/supabase/` is the only code that imports `@supabase/supabase-js` (lazily, via `createSupabaseServices`). `SupabaseProgressRepository` implements `ProgressRepository` and `SyncService` by wrapping `LocalProgressRepository`: local write first, debounced upload with retries, optimistic concurrency on `revision`, and a user prompt on conflicts. Core-side contracts are `core/auth` (`AuthService`) and `core/sync` (`SyncService`); the UI reaches them via `useAuth()` (`src/app/auth.tsx`) and `useSyncState()` (`src/app/sync.tsx`).
- `src/data/index.ts` `createRepositories(source, store, cloud?)` and `src/main.tsx` are the composition root. They are the only places that choose concrete implementations.
- `src/features/*` and `src/app/*` import only from `core/` (types and interfaces). They get implementations through `ServicesProvider` / `useRepositories()`, and progress through `ProgressProvider` / `useProgress()` (in `src/app/providers.tsx`). They must never import JSON files or `data/local`.

Game flow: `core/games` builds the questions and drives the session. `features/games/GamePage.tsx` renders it. The finished `GameResult` is written to progress (XP, streak, per-verb stats, SRS box, topic completion/unlocking). Gameplay rules (round size, XP formula, level curve `50(L-1)^2`, SRS intervals, answer normalisation) are listed in the roadmap table of `docs/ARCHITECTURE.md`.

## Dataset pipeline

`data-pipeline/build_dataset.py` (modules in `data-pipeline/pipeline/`, overview in `data-pipeline/README.md`) generates `src/data/processed/dataset.json`. Never hand-edit that file or `docs/data-quality-report.md`; change the pipeline or `data-pipeline/content/topics.json` and rebuild. Sources: Kaikki (English-Wiktionary German verbs) for forms and glosses, Goethe A1–B1 PDFs for CEFR, Tatoeba for examples and frequency, Wikidata for cross-checking, Kaikki Urdu entries for Urdu. Wikidata results are cached in `data-pipeline/raw/wikidata_forms.json`; `--no-wikidata` reuses the cache.

Verb ids are `verb_<infinitive>` and hand-authored topic ids are fixed: saved user progress refers to both, so don't rename them.

## Data rules

- Unknown linguistic fields are `null` or absent, never guessed. The UI must show "not available". `cefr` is either `{level, confidence, provenance}` or `null`.
- Every record carries a `confidence` (`verified` | `sourced` | `needs-review` | `sample`). Processed verbs are `sourced`, or `needs-review` when sources disagree; nothing is `verified`. Urdu glosses are always `needs-review`. The sample dataset is all `sample`.
- The Goethe word lists are copyrighted: store only the derived level flag, never list text.
- `UserProgress` has a `schemaVersion` (currently 2). Changing its shape means adding a step to `migrateProgress`/`parseProgress` in `core/progress/schema.ts`, which both backup import and cloud loads use, and updating `mergeProgress` in `core/progress/merge.ts`. Never overwrite data whose `schemaVersion` is newer than the app's.

## Accounts rules

- Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable key) may reach the browser. The secret key is `SUPABASE_SECRET_KEY`, read only in `api/`. `.env*` is git-ignored (except `.env.example`, which holds placeholders only).
- Access control is Row Level Security in `supabase/schema.sql` (`user_id = auth.uid()` for every operation). Schema changes go there and must be run in the Supabase SQL editor.
- Progress is never overwritten silently: conflicts go through the user's choice (merge / keep account / keep device). Cloud data is untrusted and goes through `parseProgress`.
- No analytics or tracking scripts. Bump `POLICY_VERSION` in `src/features/privacy/policy.ts` when the privacy policy text changes.
- `data-pipeline/raw/` (downloaded dumps) is git-ignored and never bundled. The processed dataset is CC BY-SA 4.0 (Wiktionary-derived); Tatoeba examples keep per-sentence attribution. Details in `docs/ARCHITECTURE.md` §4.
