# Security policy

## Reporting a problem

Please don't open a public issue. Use **Security → Report a vulnerability** in this repository, and include the steps to reproduce it. If that button is missing, the owner can turn on private vulnerability reporting in the repository settings.

## How Kadai is protected

- The Supabase service role key exists only on the API server. The website has only the anon key.
- Row-level security is on for every table with no public policies, so the anon key can't read or write data.
- The API checks the login token and the role on every private endpoint. Triggers in the database check roles a second time.
- Nobody can sign up as an admin.
- The public dashboard endpoint returns totals and shop listings only: no customers, phone numbers, owners or wallet balances.
- GitHub Actions has read-only access to the code. Deploy hooks are stored as secrets and never printed.

## If a key leaks

| Key | What to do |
|---|---|
| Supabase service role key | Replace it in the Supabase API settings, then update it in Render and `backend/.env` |
| OpenRouter key | Delete it at openrouter.ai/keys and create a new one |
| Render deploy hook | Regenerate it in the service settings, then update the GitHub secret |

Removing a key from the latest commit is not enough, because git keeps the history. Always replace the key.
