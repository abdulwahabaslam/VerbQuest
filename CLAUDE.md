# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

VerbQuest: gamified German verb learning. Frontend-only React 19 + TypeScript + Vite + Tailwind, with local persistence (IndexedDB). It has no backend, no auth and no paid APIs. `docs/ARCHITECTURE.md` holds the data model, the Phase 6 dataset plan, licensing limits and the roadmap. Phases 1–5 are done; Phase 6 (real dataset pipeline) and Phase 7 have not started. Update the status in `README.md` and `docs/ARCHITECTURE.md` when a phase changes.

## Commands

```
npm run typecheck   # two passes: tsconfig.core.json (core/data/persistence, no DOM types) then tsconfig.json (whole app)
npm test            # node:test via tsx, runs tests/*.test.ts and tests/*.test.tsx
npm run dev         # Vite dev server
npm run build       # tsc -b && vite build
npm run data:sample # regenerates src/data/sample/dataset.sample.json (uses python3; on Windows you may need `python`)
```

Run a single test file: `npx tsx --test tests/games.test.ts`. Filter by test name: `npx tsx --test --test-name-pattern="pattern" tests/games.test.ts`.

Tests use Node's built-in runner (`node:test` + `node:assert/strict`), not Jest or Vitest. `tests/ui.test.tsx` builds a JSDOM by hand before it dynamically imports React Testing Library and the app. Because `tests/` is outside `tsconfig.json`, tsx uses the classic JSX transform there, so UI test files must `import React`. UI tests render `App` inside `MemoryRouter` with `createRepositories(source, new MemoryStore())`.

## Architecture

Layering, which must be kept:
- `src/core/` is framework-free: domain types, repository interfaces (`VerbRepository`, `TopicRepository`, `TranslationRepository`, `ProgressRepository`), validators, pure game engine (`core/games`: question generation, session state machine, seeded random) and progression logic (`core/progress`: XP levels, achievements, Leitner SRS). It is typechecked separately with no DOM/React types, so keep React out of it.
- `src/data/local/` holds the JSON-backed repository implementations over a `DatasetStore`. Only `bundledDatasetSource.ts` knows where the dataset JSON lives (it loads it with a dynamic import). Phase 6 swaps that one import.
- `src/persistence/` defines `KeyValueStore`, the only abstraction over IndexedDB (`IndexedDbStore`, plus `MemoryStore` for tests). It also has `LocalProgressRepository` (serialised writes, streaks, XP) and the versioned JSON export/import.
- `src/data/index.ts` `createRepositories()` and `src/main.tsx` are the composition root. They are the only places that choose concrete implementations.
- `src/features/*` and `src/app/*` import only from `core/` (types and interfaces). They get implementations through `ServicesProvider` / `useRepositories()`, and progress through `ProgressProvider` / `useProgress()` (in `src/app/providers.tsx`). They must never import JSON files or `data/local`.

Game flow: `core/games` builds the questions and drives the session. `features/games/GamePage.tsx` renders it. The finished `GameResult` is written to progress (XP, streak, per-verb stats, SRS box, topic completion/unlocking). Gameplay rules (round size, XP formula, level curve `50(L-1)^2`, SRS intervals, answer normalisation) are listed in the roadmap table of `docs/ARCHITECTURE.md`.

## Data rules

- Unknown linguistic fields are `null` or absent, never guessed. The UI must show "not available". `cefr` is either `{level, confidence, provenance}` or `null`.
- Every record carries a `confidence` (`verified` | `sourced` | `needs-review` | `sample`). All current verbs are hand-authored `sample` data: CEFR levels are placeholders and Urdu glosses are unreviewed.
- `UserProgress` has a `schemaVersion`. Changing its shape means handling migration in import/export.
- `data-pipeline/raw/` (downloaded dumps) is git-ignored and never bundled. Licensing constraints for derived data (CC BY-SA from Wiktionary, Tatoeba per-record attribution, Goethe lists) are in `docs/ARCHITECTURE.md` §4.
