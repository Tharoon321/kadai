<p align="center"><img src="frontend/public/favicon.svg" width="72" alt=""></p>
<h1 align="center">Kadai</h1>
<p align="center">Find any product at a shop near you in Chennai, compare prices, and order it.</p>
<p align="center">
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/deploy.md">Deployment</a> ·
  <a href="docs/sql-queries.md">SQL reference</a> ·
  <a href=".github/CONTRIBUTING.md">Contributing</a>
</p>

![The market dashboard: a 3D view of ten shops around VIT Chennai, each with a stack of crates for the items it sells cheapest](docs/images/insights-dashboard.png)

Small shops rarely appear in online search, so people walk to the nearest one and pay what it asks. Kadai lists what local shops sell, with price, stock and opening hours, and shows which one nearby is the best choice.

PostgreSQL is the core of the system: distance, prices, rankings and penalties are all worked out in SQL or Python, never by the AI.

## Features

| For | What they can do |
|---|---|
| **Customers** | Search in English, Tamil, Tanglish or with typos. Sort by distance or price. Compare a whole basket across shops. Order for pickup, shop delivery or a Kadai delivery partner. Report a wrong price. |
| **Shopkeepers** | Put a shop on the map. Add products by typing a sentence such as "tomato 28rs kg 50 stock". Update prices and stock, and handle orders. |
| **Delivery partners** | Go on duty, get the nearest job automatically, and update its status. |
| **Admins** | Review price complaints and apply a warning, fine, suspension or block, with a suggested penalty based on the last 90 days. |
| **Everyone** | Explore the live 3D market dashboard at `/insights`. |

## Technology

| Layer | Built with |
|---|---|
| Database | PostgreSQL on Supabase, PostGIS for distance, pg_trgm for fuzzy search |
| API | Python 3.11, FastAPI |
| Website | React 19, Vite, React Router, Leaflet with OpenStreetMap, three.js |
| Login | Supabase Auth, with roles kept in the database |
| AI | OpenRouter free models, only to tidy text and write short explanations. The app works without it. |
| Delivery | GitHub Actions for checks and deployment, Render for hosting |

## Services

Each service has a free plan that is enough to run Kadai. Limits were checked in January 2027 and can change.

| Service | Used for | Free plan limits |
|---|---|---|
| [Supabase](https://supabase.com) | Database and login | 500 MB database, 50,000 monthly users. Pauses after 1 week without use. |
| [Render](https://render.com) | Hosting | The API sleeps after 15 minutes without visits and takes about a minute to wake. 750 hours a month. |
| [GitHub](https://github.com) | Code and CI/CD | Actions are free for public repositories. Private ones get about 2,000 minutes a month. |
| [OpenRouter](https://openrouter.ai) | AI text clean-up | 20 requests a minute and 50 a day with models ending in `:free`. |
| [OpenStreetMap](https://www.openstreetmap.org) | Map images | Needs no account. Not meant for heavy traffic. |

## Getting started

You need Python 3.11 or newer, Node.js 22 or newer, and a free [Supabase](https://supabase.com) project.

**1. Database.** In the Supabase SQL editor, run these files in order: `supabase/schema.sql`, `supabase/functions.sql`, `supabase/seed.sql`.

**2. API.** Copy `backend/.env.example` to `backend/.env` and fill it in. Then:

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate          # macOS and Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

The API runs at http://localhost:8000, with interactive documentation at http://localhost:8000/docs.

**3. Website.** Copy `frontend/.env.example` to `frontend/.env` and fill it in (anon key only). Then:

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173.

> **Windows:** keep the project outside OneDrive, for example in `C:\dev\kadai`. OneDrive moves files from `.venv` and `node_modules` to the cloud, which makes Python and Node hang.

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `SUPABASE_URL` | `backend/.env` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `backend/.env` | Full database access. **Backend only, never in the website or in git.** |
| `OPENROUTER_API_KEY` | `backend/.env` | OpenRouter key |
| `OPENROUTER_MODEL` | `backend/.env` | One model, or several separated by commas as fallbacks |
| `FRONTEND_ORIGINS` | `backend/.env` | Website addresses allowed to call the API (only needed once deployed) |
| `VITE_API_URL` | `frontend/.env` | API address |
| `VITE_SUPABASE_URL` | `frontend/.env` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `frontend/.env` | Public key, used only for login |

## Tests

| Part | Run in | Command |
|---|---|---|
| API | `backend/` | `ruff check .` and `pytest --cov=app` |
| Website | `frontend/` | `npm run lint`, `npm test` and `npm run build` |
| SQL | `supabase/tests/` | `npm ci`, then `npm test` |

The SQL tests load the real schema, functions and seed data into a temporary Postgres inside Node, so they need no server and no Docker.

## CI/CD

Every pull request runs all the checks above. A push to `main` runs them again and, if they pass, deploys the API and then the website to Render and waits until the new commit answers. Setup is in the [deployment guide](docs/deploy.md).

## Project structure

```text
kadai/
├── .github/        CI/CD pipeline, contributing guide, security policy
├── backend/
│   ├── app/routes/     one file per group of endpoints
│   ├── app/services/   business rules: basket, order status, penalties, text
│   └── tests/
├── frontend/
│   ├── src/pages/      one file per screen
│   ├── src/components/ shared parts; insights/ holds the 3D dashboard
│   └── tests/
├── supabase/       schema.sql, functions.sql, seed.sql and SQL tests
├── docs/           architecture, data model, SQL reference, deployment
└── render.yaml     hosting for the API and the website
```

## Documentation

- [Architecture](docs/architecture.md): how the parts fit together, and why
- [ER diagram](docs/er-diagram.md): tables, keys and 3NF notes
- [SQL reference](docs/sql-queries.md): every function, trigger, view and index
- [Database setup](supabase/README.md): run order, admin accounts and resetting the data
- [Deployment](docs/deploy.md): GitHub Actions and Render, step by step
- [Contributing](.github/CONTRIBUTING.md) and [security policy](.github/SECURITY.md)
