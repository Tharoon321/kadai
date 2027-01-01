## What changed and why

## How it was checked

- [ ] Backend: `ruff check .` and `pytest`
- [ ] Frontend: `npm run lint`, `npm test` and `npm run build`
- [ ] Database: `npm test` in `supabase/tests`
- [ ] Tried by hand in the browser

## Before merging

- [ ] No secrets in the diff (`.env` files, service role key, OpenRouter key)
- [ ] SQL changed? Say which files to run again in Supabase, and in what order
- [ ] Docs updated if behaviour, endpoints or environment variables changed
