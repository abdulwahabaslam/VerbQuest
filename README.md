# VerbQuest

Gamified German verb learning. React + TypeScript + Vite + Tailwind, local-first persistence (IndexedDB), no paid APIs.
Optional Supabase accounts keep progress in step across devices; without an account everything works offline on the device.
See `docs/ARCHITECTURE.md` for architecture, data model, dataset pipeline, accounts, licensing limits and roadmap.

## Status: Phase 6 (real dataset) and accounts complete

Done and verified:
- Accounts (optional): email + password sign-up with confirmation email, sign-in, password reset; progress saved locally first and
  synced to Supabase with retries, a not-synced indicator and an explicit merge prompt on conflicts; `/privacy` page, consent and
  age record at sign-up, download of all personal data, and account deletion through a server-side function (`api/delete-account.ts`)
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
npm run typecheck   # core, app, then the api/ serverless functions
npm test            # node test runner via tsx (core, games, progress, merge, sync, accounts, jsdom UI, processed dataset)
npm run dev         # Vite dev server
npm run data:fetch  # download dataset sources (~800 MB, git-ignored)
npm run data:build  # rebuild src/data/processed/dataset.json and the quality report (needs pdftotext)
```

## Accounts setup

Accounts are on only when the build has `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the Supabase publishable key).
Copy `.env.example` to `.env.local` for local development; `.env*` files are git-ignored. Without these variables the app
runs local-only and hides all account UI. Account deletion also needs the server-only `SUPABASE_SECRET_KEY` in the Vercel
project (never a `VITE_` variable). Run `supabase/schema.sql` once in the Supabase SQL editor to create the progress
table and its Row Level Security policies. No analytics or tracking scripts are included.

## Data notes

Forms and glosses are sourced from Wiktionary and not independently verified; about 2% of verbs are marked
`needs-review` where sources disagree. CEFR levels exist only for verbs on the Goethe A1–B1 lists. Urdu glosses
are matched through English and need native review. Topic notes are hand-written and not reviewed by a teacher.
The processed dataset contains Wiktionary-derived data and is CC BY-SA 4.0; Tatoeba sentences are CC BY 2.0 FR.
