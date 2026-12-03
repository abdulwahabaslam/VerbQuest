# VerbQuest

Gamified German verb learning. Frontend-only (React + TypeScript + Vite + Tailwind), local persistence, no backend, no paid APIs.
See `docs/ARCHITECTURE.md` for architecture, data model, dataset pipeline, licensing limits and roadmap.

## Status: Phase 6 (real dataset) complete

Done and verified:
- Phase 6: dataset pipeline in `data-pipeline/`. The app ships 1,500 German verbs from Wiktionary (via Kaikki.org), with Präsens/Präteritum/Partizip II cross-checked against Wikidata, Tatoeba example sentences with attribution, CEFR A1–B1 levels from the Goethe-Institut word lists (level flag only), Urdu glosses (unreviewed), generated topics per level, a per-verb Sources section, and `docs/data-quality-report.md`
- Phase 5: XP levels, 11 achievements, Leitner spaced repetition (boxes 0-6, review intervals 0/1/2/4/8/16/32 days), due-for-review queue, Revision game, dashboard level/review/achievement sections
- Phase 4: Meaning Match, Conjugation Challenge and Fill in the Blank (pure engine in `src/core/games`, UI in `src/features/games`), results saved to progress (XP, streak, per-verb stats, topic completion and unlocking), Practice page and per-topic practice
- Phase 3: objectives and learning notes per topic (hand-written), pass-to-unlock progression across CEFR levels, per-level progress, locked-topic prerequisite message
- Phase 2: layout, Dashboard, Learning Path, Verb Explorer, Verb Detail, Settings (theme, language, daily goal, export/import/reset)
- Phase 1: domain types, repository interfaces, JSON-backed repositories behind a `DatasetSource`, IndexedDB persistence, JSON export/import, record validator

Not started: Phase 7 (remaining games, advanced grammar, analytics, multilingual polish).

## Commands

```
npm install
npm run typecheck   # core + app
npm test            # node test runner via tsx (core, games, progress, jsdom UI, processed dataset)
npm run dev         # Vite dev server
npm run data:fetch  # download dataset sources (~800 MB, git-ignored)
npm run data:build  # rebuild src/data/processed/dataset.json and the quality report (needs pdftotext)
```

## Data notes

Forms and glosses are sourced from Wiktionary and not independently verified; about 2% of verbs are marked
`needs-review` where sources disagree. CEFR levels exist only for verbs on the Goethe A1–B1 lists. Urdu glosses
are matched through English and need native review. Topic notes are hand-written and not reviewed by a teacher.
The processed dataset contains Wiktionary-derived data and is CC BY-SA 4.0; Tatoeba sentences are CC BY 2.0 FR.
