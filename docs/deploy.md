# Deploying Kadai (free tiers)

Backend → **Render** (free web service). Frontend → **Netlify** (free). Database and login → **Supabase** (already set up).
Do the steps in this order: the frontend needs the backend's URL, and the backend needs the frontend's URL.

## 0. Before you start

1. All three SQL files have been run in Supabase (`schema.sql`, `functions.sql`, `seed.sql`, in that order). If you ran an older `functions.sql`, run the current one again.
2. Put the project on GitHub (a private repo is fine). Render and Netlify both deploy from GitHub.
   - Check that `git status` doesn't list any `.env` file. They are in `.gitignore`, and they must never be pushed.
3. Have these ready from **Supabase → Project Settings → API**: the Project URL, the `anon` key and the `service_role` key.
4. Have your OpenRouter API key and a free model name (any model ending in `:free` at https://openrouter.ai/models).

## 1. Backend on Render

1. Sign in at https://render.com with GitHub.
2. Click **New → Blueprint**, pick the Kadai repo and click **Connect**. Render reads `render.yaml` from the repo root.
   - Without the blueprint, use **New → Web Service** and set:

     | Setting | Value |
     |---|---|
     | Root Directory | `backend` |
     | Runtime | Python |
     | Build Command | `pip install -r requirements.txt` |
     | Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
     | Health Check Path | `/health` |
     | Instance type | Free |
3. Fill in the environment variables Render asks for:

   | Key | Value |
   |---|---|
   | `SUPABASE_URL` | your Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | the **service_role** key (this one stays on Render only) |
   | `OPENROUTER_API_KEY` | your OpenRouter key |
   | `OPENROUTER_MODEL` | e.g. `meta-llama/llama-3.3-70b-instruct:free` |
   | `FRONTEND_ORIGINS` | leave empty for now; filled in at step 3 |
   | `PYTHON_VERSION` | `3.11.11` (the blueprint sets it already) |
4. Click **Apply** (or **Create Web Service**) and wait for "Live", about 2–4 minutes.
5. Copy the URL, e.g. `https://kadai-api.onrender.com`. Open `https://kadai-api.onrender.com/health`; it should show `{"status":"ok"}`.
6. Open `https://kadai-api.onrender.com/search?q=tomato&lat=12.84&lng=80.15`. It should list 3 shops.

The free plan sleeps after 15 minutes with no visits. The first request after that takes up to a minute, so open `/health` a minute before a demo.

## 2. Frontend on Netlify

1. Sign in at https://app.netlify.com with GitHub.
2. Click **Add new site → Import an existing project → GitHub**, then pick the repo.
3. Set **Base directory** to `frontend`. Build command `npm run build` and publish directory `frontend/dist` are filled in from `frontend/netlify.toml`.
4. Under **Environment variables**, add:

   | Key | Value |
   |---|---|
   | `VITE_API_URL` | the Render URL, e.g. `https://kadai-api.onrender.com` (no trailing slash) |
   | `VITE_SUPABASE_URL` | your Supabase Project URL |
   | `VITE_SUPABASE_ANON_KEY` | the **anon** key (never the service_role key) |
5. Click **Deploy** and wait for "Published". Copy the site URL, e.g. `https://kadai-chennai.netlify.app`. You can rename the site under **Site configuration → Change site name**.

## 3. Connect the two

1. **Render → kadai-api → Environment**: set `FRONTEND_ORIGINS` to the Netlify URL, e.g. `https://kadai-chennai.netlify.app` (no trailing slash; separate several with commas). Save, and Render restarts the backend.
2. **Supabase → Authentication → URL Configuration**:
   - set **Site URL** to the Netlify URL;
   - add `https://kadai-chennai.netlify.app/**` under **Redirect URLs**.

   This makes the sign-up confirmation email link open your site instead of localhost.

## 4. Check the live site

1. The home page loads. Search "tomato" shows results and a map.
2. Refresh the page on `/search?q=tomato`. It should still load, not 404 (that's what `netlify.toml` fixes).
3. Sign up as a customer, confirm the email, log in and place a pickup order at Annai Kirana Stores (open 7 AM – 10 PM).
4. Log in as the shopkeeper and admin accounts and open `/shop` and `/admin`.

## Troubleshooting

| Problem | Fix |
|---|---|
| Browser console says "blocked by CORS policy" | `FRONTEND_ORIGINS` on Render must match the Netlify URL exactly: `https://`, no trailing `/`. |
| "Can't reach Kadai right now" | The Render service is waking up; wait a minute. Otherwise check `VITE_API_URL` and redeploy Netlify (VITE_ values are baked in at build time). |
| 404 when refreshing a page | Base directory must be `frontend` so Netlify finds `netlify.toml`. |
| Confirmation email opens localhost | Set the Supabase Site URL (step 3.2). |
| Render build fails on Python | Make sure `PYTHON_VERSION` is `3.11.11` and Root Directory is `backend`. |
| Search returns 500 | Check Render's **Logs**; usually a wrong `SUPABASE_URL` or service role key, or `functions.sql` not run. |
| AI features don't change anything | The app falls back to plain text without OpenRouter. Check `OPENROUTER_API_KEY` and that the model name still exists. |
