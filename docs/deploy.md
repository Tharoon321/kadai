# Deployment

The API and the website run on **Render**, the database and login on **Supabase**, and **GitHub Actions** tests and deploys every change. All of it fits in free plans. The first setup takes about 30 minutes.

Do the steps in order.

## 1. Supabase

1. Open the project at https://supabase.com/dashboard. If it says **Paused**, choose **Restore project** and wait until it is healthy.
2. In the **SQL Editor**, run the files:
   - **New project:** `schema.sql`, `functions.sql`, `seed.sql`, `online.sql`, then `online_seed.sql`.
   - **Existing project:** `functions.sql`, `online.sql`, then `online_seed.sql`. All three are safe to run again.
3. In **Project Settings → API**, find the Project URL, the `anon` key and the `service_role` key. You will paste them into Render.

## 2. GitHub

1. Create an empty repository at https://github.com/new, with no README.
2. Check that no secrets are about to be uploaded. This should list only the two `.env.example` files:

   ```bash
   git ls-files | grep .env
   ```
3. Push:

   ```bash
   git remote add origin https://github.com/<your-name>/kadai.git
   git push -u origin main
   ```

The first pipeline run starts on its own, under the repository's **Actions** tab. The three checks should pass. The deploy jobs say "not deployed", because Render isn't connected yet.

## 3. Render

1. Sign in at https://render.com with GitHub.
2. Choose **New → Blueprint** and pick the repository. Render reads `render.yaml` and shows two services, `kadai-chennai-api` and `kadai-chennai`.
3. Fill in the values it asks for:

   | Service | Key | Value |
   |---|---|---|
   | kadai-chennai-api | `SUPABASE_URL` | Project URL |
   | kadai-chennai-api | `SUPABASE_SERVICE_ROLE_KEY` | the **service_role** key |
   | kadai-chennai-api | `OPENROUTER_API_KEY` | your OpenRouter key |
   | kadai-chennai-api | `OPENROUTER_MODEL` | the value in `backend/.env.example` |
   | kadai-chennai-api | `FRONTEND_ORIGINS` | `https://kadai-chennai.onrender.com` |
   | kadai-chennai | `VITE_API_URL` | `https://kadai-chennai-api.onrender.com` |
   | kadai-chennai | `VITE_SUPABASE_URL` | Project URL |
   | kadai-chennai | `VITE_SUPABASE_ANON_KEY` | the **anon** key, never service_role |

4. Apply the blueprint and wait until both services are live.
5. **Compare the real addresses** at the top of each service page with the two you typed. If a name was taken, Render adds some letters. In that case, correct `FRONTEND_ORIGINS` and `VITE_API_URL`, then deploy both again (**Manual Deploy**). The website needs this because its settings are built into the files.

## 4. Login links

In **Supabase → Authentication → URL Configuration**:

- **Site URL:** the website address, such as `https://kadai-chennai.onrender.com`
- **Redirect URLs:** the same address followed by `/**`

Without this, the confirmation email sends new users to localhost.

## 5. Connect GitHub Actions to Render

1. In Render, open each service, go to **Settings → Deploy Hook**, and copy the URL. Treat it like a password.
2. In GitHub, go to **Settings → Secrets and variables → Actions** and add:

   | Tab | Name | Value |
   |---|---|---|
   | Secrets | `RENDER_API_DEPLOY_HOOK` | the deploy hook of kadai-chennai-api |
   | Secrets | `RENDER_WEB_DEPLOY_HOOK` | the deploy hook of kadai-chennai |
   | Variables | `API_URL` | `https://kadai-chennai-api.onrender.com` |
   | Variables | `WEB_URL` | `https://kadai-chennai.onrender.com` |

3. Go to **Actions → CI/CD → Run workflow**. The two deploy jobs should finish with "is live".

From now on, every push to `main` that passes the checks goes online by itself.

**Recommended:** in **Settings → Rules**, require the three checks before merging to `main`.

**Status badge:** put this at the top of `README.md`:

```markdown
![CI/CD](https://github.com/<your-name>/kadai/actions/workflows/ci-cd.yml/badge.svg)
```

## 6. Check the live site

1. `<API address>/health/ready` shows `{"status":"ready"}`.
2. Searching "tomato" on the website shows shops and a map.
3. Refreshing `/search?q=tomato` still works, with no 404.
4. `/insights` shows ten shops in 3D.
5. Sign up, confirm by email, log in, and place a pickup order at a shop that is open.

## Going back to an earlier version

In Render, open the service, choose an earlier deploy under **Events**, and select **Rollback**. Then revert the commit in git as well, or the next push brings the problem back. SQL changes are not rolled back: run the earlier version of the file.

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| "The database is not reachable right now" | Supabase is paused. Restore it in the dashboard (step 1). |
| The first request takes about a minute | The free API was asleep. It stays awake while it has visitors. |
| "blocked by CORS policy" in the browser console | `FRONTEND_ORIGINS` must match the website address exactly: `https://`, and no `/` at the end. |
| "Can't reach Kadai right now" | The API is waking up, or `VITE_API_URL` is wrong. After changing it, deploy the website again. |
| Only the basket comparison fails, with a 500 | `online.sql` has not been run in Supabase. Run it, then `online_seed.sql`. |
| Only the dashboard fails, with a 500 | `functions.sql` in Supabase is an older version. Run it again. |
| The deploy job says "not live" | The build failed or is slow. Look at the service's logs in Render. |
| The deploy job says "HTTP 401" or "HTTP 404" | The deploy hook secret is wrong. Copy it from Render again. |
| The confirmation email opens localhost | Set the Site URL (step 4). |
| AI features change nothing | The daily free limit is used up, or the model no longer exists. The app keeps working without it. |
