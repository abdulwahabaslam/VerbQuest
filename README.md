# VerbQuest

VerbQuest is a web app for learning German verbs through short games. You move along a learning path ordered
by CEFR level (A1 → B1), practise each topic's verbs in quick rounds, earn XP and achievements, and come back to
the verbs a spaced-repetition schedule says you are about to forget.

The app ships 1,500 German verbs built from open sources: Wiktionary, Wikidata and Tatoeba, with CEFR levels from
the Goethe-Institut word lists. Each verb has full conjugation tables, English meanings, Urdu meanings where
available, and real example sentences. VerbQuest runs entirely in the browser, keeps your progress on your
device, and works offline. An account is optional and only syncs progress between devices.

## What you can do

**Start**
- **Landing page** (`/`, where the app starts): what VerbQuest is, with an animated verb mascot whose belly changes
  from *gehen* to *geht*, *ging* and *gegangen*, a section menu, and an FAQ. "Start learning" opens the dashboard
  (`/dashboard`); the VerbQuest wordmark and the footer link in the app lead back to it.

**Learn**
- **Learning path**: 71 topics grouped by CEFR level. Each topic has objectives and a short learning note. You
  unlock the next topic by passing the current one.
- **Verb explorer**: search all 1,500 verbs by German word or meaning, and filter by CEFR level, verb type,
  auxiliary, separable prefix and reflexive use.
- **Verb detail**: Präsens and Präteritum tables, Partizip II, the Perfekt auxiliary (*haben* / *sein*),
  separable and reflexive information, meanings, up to three example sentences with translations, related verbs,
  and the sources and licences behind the entry.

**Practise**
- **Meaning Match**: pick the right meaning of a German verb.
- **Conjugation Challenge**: type the correct form for a given person and tense.
- **Fill in the Blank**: complete a real example sentence with the right verb form.
- **Revision**: a mixed round made of the verbs that are due for review.

A round has up to 10 questions. Typed answers ignore case and accept *ae / oe / ue / ss* for *ä / ö / ü / ß*.

**Progress**
- XP and levels, daily streaks, a daily goal and 11 achievements.
- Leitner spaced repetition: a verb you get fully right moves up a box and comes back later (after 1, 2, 4, 8,
  16 or 32 days). A verb with any mistake goes back to box 0 and is due again straight away.
- A dashboard with your level, streak, verbs due for review, per-level progress and achievements.

**Your data**
- Progress is stored in your browser (IndexedDB). You don't need an account.
- Settings: theme, translation language (English or Urdu), daily goal, and backup export / import / reset.
- With an optional account (email + password), progress syncs across devices. It is saved locally first and
  uploaded in the background. If two devices disagree, you choose whether to merge them or keep one copy. Nothing
  is overwritten silently. You can download all your personal data or delete your account from Settings.
- There are no analytics or tracking scripts.

## Tech stack

| Area | Choice |
|---|---|
| App | React 19, TypeScript, Vite, React Router, Zustand, Tailwind CSS, Lucide icons |
| Storage | IndexedDB in the browser (local-first) |
| Accounts (optional) | Supabase Auth plus one `progress` table protected by Row Level Security |
| Server code | One Vercel function, `api/delete-account.ts`, used only for account deletion |
| Dataset pipeline | Python 3.10+ (standard library only) and `pdftotext` |
| Tests | Node's built-in test runner via `tsx`, JSDOM and React Testing Library for UI tests |

No paid APIs are used.

## Getting started

Requirements: Node.js 22 or later.

```bash
npm install
npm run dev        # open the URL Vite prints
```

This runs the full app in local-only mode with the bundled dataset. You don't need a backend or any environment
variables.

### Commands

```bash
npm run dev          # Vite dev server
npm run build        # typecheck and production build into dist/
npm run preview      # serve the production build
npm run typecheck    # three passes: core (no DOM types), whole app, api/ functions
npm test             # all tests (core, games, progress, sync, accounts, UI, dataset)
npm run data:fetch   # download the dataset sources (~800 MB, git-ignored)
npm run data:build   # rebuild src/data/processed/dataset.json and docs/data-quality-report.md
npm run data:split   # split dataset.json into the index and details files the app loads (runs before dev/build)
```

Run one test file with `npx tsx --test tests/games.test.ts`.

### Enabling accounts (optional)

1. Create a Supabase project and run [supabase/schema.sql](supabase/schema.sql) once in its SQL editor. This
   creates the `progress` table and its Row Level Security policies.
2. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the
   publishable key). Both are public by design: Row Level Security protects the data.
3. For account deletion in production, set `SUPABASE_SECRET_KEY` in the Vercel project. It is read only by
   `api/delete-account.ts` and must never be given a `VITE_` prefix.

If you skip these variables, the app hides all account features.

## Project structure

```
src/
  core/          framework-free domain: types, repository interfaces, game engine, XP / achievements / SRS,
                 progress schema, migration and merge
  data/          repository implementations: local JSON dataset, Supabase sync (the only supabase-js import)
  persistence/   IndexedDB key-value store, local progress repository, backup export/import
  features/      pages: landing, dashboard, learning path, verb explorer, verb detail, games, settings, account, privacy
  app/           router, layout, providers, auth and sync state
api/             Vercel serverless function for account deletion
supabase/        database schema and RLS policies
data-pipeline/   offline Python scripts that build the dataset (never bundled)
tests/           unit, integration and UI tests
docs/            architecture, data model, roadmap and data-quality report
```

The UI depends only on interfaces from `src/core`. Concrete implementations are chosen in one place
(`src/data/index.ts` and `src/main.tsx`). [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the architecture,
data model, sync design and roadmap. [data-pipeline/README.md](data-pipeline/README.md) explains how the dataset
is built.

## The dataset

| Source | Used for | Licence |
|---|---|---|
| English Wiktionary (via Kaikki.org) | forms, meanings, auxiliary, verb type, Urdu meanings | CC BY-SA 4.0 / GFDL |
| Wikidata lexemes | cross-checking Präsens, Präteritum, Partizip II | CC0 |
| Tatoeba | example sentences and frequency ranking | CC BY 2.0 FR (per-sentence attribution kept) |
| Goethe-Institut A1–B1 word lists | CEFR level flag only (the list text is not stored) | © Goethe-Institut |

Coverage and known gaps are reported in [docs/data-quality-report.md](docs/data-quality-report.md), which the
pipeline regenerates on every build. Things to know:

- Forms and meanings come from Wiktionary and have not been independently verified. About 2% of verbs are marked
  *needs review* because the sources disagree.
- Only verbs on the Goethe A1–B1 lists (about 44%) have a CEFR level. The app shows "not available" rather
  than guessing.
- Urdu meanings (about 43% of verbs) are matched through English glosses and need review by a native speaker.
- Topic notes are hand-written and have not been reviewed by a teacher.

The processed dataset (`src/data/processed/dataset.json`) is derived from Wiktionary and is licensed
CC BY-SA 4.0. Tatoeba sentences keep their individual attribution.

## Status and roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Domain types, repositories, IndexedDB persistence, export/import | Done |
| 2 | Layout, dashboard, learning path, verb explorer, verb detail, settings | Done |
| 3 | Topic objectives and notes, CEFR progression, unlocking | Done |
| 4 | Meaning Match, Conjugation Challenge, Fill in the Blank | Done |
| 5 | XP levels, achievements, streaks, spaced repetition, Revision | Done |
| 6 | Real dataset pipeline (1,500 sourced verbs) and quality report | Done |
| Accounts | Optional sign-in, cloud sync with merge, privacy page, data download, account deletion | Done |
| Landing | Landing page at `/` with an animated mascot, section menu and FAQ; dashboard at `/dashboard` | Done |
| 7 | More games, advanced grammar, learning analytics, multilingual polish | Not started |
