# Contributing

## Setup

Follow [Getting started](../README.md#getting-started). Keep the project outside OneDrive, Dropbox and similar folders.

## Workflow

1. Create a branch from `main`: `feature/…`, `fix/…` or `docs/…`.
2. Keep the change small and about one thing.
3. Run the checks for the parts you touched (see [Tests](../README.md#tests)).
4. Open a pull request and fill in the template. CI must pass before merging, because `main` goes straight to the live site.

Write commit messages as instructions: "Add price history chart", not "added chart".

## Rules

- **Money, distance and ranking are calculated in SQL or Python**, never by the AI and never in the browser.
- **Secrets stay in `.env` files.** The service role key is for the backend only.
- **The app must work when the AI doesn't.** Every AI call needs a fallback and a test for it.
- **Coordinates are longitude first** in PostGIS: `ST_MakePoint(lng, lat)`.
- A change that touches several tables is one SQL function, so it is one transaction.

## Code style

| Part | Style |
|---|---|
| Python | `ruff`, lines up to 120 characters, short docstrings. Business rules go in `services/` with a pytest test. |
| JavaScript | `eslint`. One file per page, API calls only in `src/api.js`, icons from `lucide-react`. |
| SQL | Comment why a constraint or function exists. Test new functions in `supabase/tests/`. |

## Changing the database

Edit `schema.sql` or `functions.sql`, add a test, and say in the pull request which file must be run again in Supabase. Run it **before** merging.
