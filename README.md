# Kadai

A hyperlocal shop finder for Chennai. Customers search for products in English, Tamil or Tanglish (typos are fine), see nearby shops by distance or price, compare a whole basket, and order for pickup, shop delivery or a Kadai delivery partner. Customers report wrong prices; admins review the reports and warn, fine, suspend or block shops.

College DBMS project (BCSE302L, VIT Chennai). The database design is the core of the project.

| Part | Stack |
|---|---|
| Database | Supabase Postgres + PostGIS + pg_trgm (`supabase/`) |
| Backend | FastAPI, Python 3.11 (`backend/`) |
| Frontend | React + Vite, React Router, Leaflet + OpenStreetMap (`frontend/`) |
| AI | OpenRouter (text clean-up and short explanations only; never maths) |

## Docs

- [ER diagram](docs/er-diagram.md): all tables, keys and the 3NF notes
- [SQL reference](docs/sql-queries.md): every trigger, function, view and key query
- [Database setup and test queries](supabase/README.md)
- [Deploying to Render and Netlify](docs/deploy.md)
- [5-minute demo script](docs/demo-script.md)

## Run it locally

1. **Database:** in the Supabase SQL editor, run `supabase/schema.sql`, then `supabase/functions.sql`, then `supabase/seed.sql`.
2. **Backend:** copy `backend/.env.example` to `backend/.env` and fill it in, then:
   ```bash
   cd backend
   python -m venv .venv
   .venv/Scripts/python -m pip install -r requirements.txt
   .venv/Scripts/python -m uvicorn app.main:app --reload
   ```
   API docs: http://localhost:8000/docs
3. **Frontend:** copy `frontend/.env.example` to `frontend/.env` (anon key only), then:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open http://localhost:5173.

On macOS or Linux, use `.venv/bin/python` instead of `.venv/Scripts/python`.

## Tests

```bash
cd backend && .venv/Scripts/python -m pytest
```

The tests cover the services (basket maths, order status rules, penalty tiers, price gaps, text parsing), the AI fallbacks with OpenRouter mocked, and the routes with a fake database.
