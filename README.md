<div align="center">

<img src="frontend/public/favicon.svg" width="76" alt="Kadai logo">

# Kadai

**Hyperlocal commerce for Chennai: find a product nearby, compare the real cost, and order it.**

[![CI/CD](https://github.com/Tharoon321/kadai/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/Tharoon321/kadai/actions/workflows/ci-cd.yml)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-PostGIS-4169E1?logo=postgresql&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.11+-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React_19-Vite-61DAFB?logo=react&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase-Auth_%26_Database-3FCF8E?logo=supabase&logoColor=white)
![OpenRouter](https://img.shields.io/badge/AI-OpenRouter-6467F2?logo=openrouter&logoColor=white)

### [Open the live website](https://kadai-chennai.onrender.com)

[Features](#features) · [AI with OpenRouter](#ai-with-openrouter) · [Architecture](#architecture) · [Data model](#data-model) · [Getting started](#getting-started) · [API](#api) · [Documentation](#documentation)

</div>

![Basket comparison: five items split between a local shop and an online app for ₹884, which saves ₹30](docs/images/basket-comparison.png)

## Overview

Small shops rarely appear in online search, so people walk to the nearest one and pay what it asks. Kadai gives every neighbourhood shop a live catalogue with prices, stock and opening hours. Customers see what is available around them and the cheapest way to buy their whole list, from local shops, online apps or both.

Two principles shape the design:

- **The database does the work.** Distances, prices, rankings and penalties are calculated in PostgreSQL or Python and covered by tests.
- **AI handles language, never numbers.** Models reached through OpenRouter understand Tamil, Tanglish, typos and free text. Every answer is checked, and the app keeps working without them.

## Features

| Role | Capabilities |
|---|---|
| **Customer** | Search in English, Tamil or Tanglish, even with typos, and see results on a map by distance or price. Compare a full basket. Order for pickup, store delivery or delivery by a Kadai partner, and follow each step. Report wrong prices. |
| **Shopkeeper** | Place a shop on the map. Add products by typing one sentence. Manage prices, stock and orders, and hand over pickup orders with a 4-digit code. |
| **Delivery partner** | Go on duty, receive a job automatically when nearest and free, and update its progress. |
| **Administrator** | Review price complaints and issue a warning, fine, suspension or block. The suggested penalty depends on approved complaints in the last 90 days. |

### Smart basket

- Compares nearby shops with Blinkit, Zepto, Swiggy Instamart, Amazon Now, Flipkart Minutes and BigBasket.
- Includes delivery fees, free-delivery limits and minimum orders in every total.
- Converts pack sizes, so 1 kg is compared with 2 × 500 g.
- Splits the list across up to three places, but only when each extra stop saves at least ₹20.
- Never swaps products: a request for milk powder is not answered with tea powder.
- Explains why an item was left out, for example because the only shops that sell it are closed.

> [!NOTE]
> Kadai is not connected to the online apps, so it ships with sample prices for them, labelled **Sample price** on the website. Customers can add the prices they see, which are then used for 7 days.

### Market insights

A live 3D view of the market at `/insights`: every shop at its real distance, and where comparing prices pays most.

![3D dashboard of the shops around VIT Chennai, with a stack of crates for the items each one sells cheapest](docs/images/insights-dashboard.png)

## AI with OpenRouter

Kadai uses [OpenRouter](https://openrouter.ai), one API for models from many providers, so the model can be changed in a setting without touching the code. It does four jobs:

| Job | Example | If the model is unavailable |
|---|---|---|
| **Understand a search** | `thakkali` → tomato, `tomoto` → tomato | A built-in list of common Tamil words, then typo-tolerant search on the typed words |
| **Read a product listing** | `ponni rice 5kg 280rs 10 bags` → name, pack size, price and stock, for the shopkeeper to check | A rule-based parser |
| **Explain a basket plan** | "Buy tomato and eggs from Sri Lakshmi Provision Store…" | The same facts in sentences built by Python |
| **Summarise a complaint** | "Claimed price is 20% higher than listed", for the administrator | The same facts in a sentence built by Python |

**How the answers are kept reliable**

- **No calculations.** Python works out every total, saving and percentage first. The model only puts them into words.
- **Checked before use.** An explanation with an unknown number, a missing shop or an invented saving is discarded. Product listings must have a valid name, pack size, price and stock.
- **Limited waiting.** Each request has an 8-second timeout, then the fallback takes over.
- **Several models.** `OPENROUTER_MODEL` accepts a list. If the first model is busy, OpenRouter tries the next.
- **Few requests.** Common Tamil words need no model, and cleaned search words are remembered until the API restarts.

The code is in [`backend/app/ai.py`](backend/app/ai.py). The key stays on the API server and is never sent to the browser.

## Architecture

```mermaid
flowchart LR
  user([Browser]) --> web[Website<br/>React · Render]
  web -- login --> auth[Supabase Auth]
  web -- requests + token --> api[API<br/>FastAPI · Render]
  web -- map images --> osm[OpenStreetMap]
  api -- checks token --> auth
  api -- service role key --> db[(PostgreSQL<br/>PostGIS · pg_trgm)]
  api -. text only, optional .-> ai[OpenRouter<br/>language models]
```

| Layer | Technology |
|---|---|
| Database | PostgreSQL on Supabase, PostGIS for distance, pg_trgm for fuzzy search |
| API | Python, FastAPI, Pydantic |
| AI | OpenRouter, with a configurable list of models |
| Website | React 19, Vite, React Router, Leaflet with OpenStreetMap, three.js |
| Authentication | Supabase Auth, with roles stored and enforced in the database |
| Delivery | GitHub Actions and Render |

A request passes from a route to a service to an SQL function. Anything that changes several tables is a single SQL function, so it is one transaction. Design decisions and their trade-offs are in the [architecture guide](docs/architecture.md).

## Data model

Fourteen tables in third normal form, with keys and constraints that keep invalid data out even if the API has a bug.

```mermaid
erDiagram
  profiles |o--o{ stores : owns
  profiles ||--o{ orders : places
  profiles ||--o{ complaints : files
  profiles ||--o{ notifications : receives
  profiles ||--o| delivery_partners : "works as"
  stores ||--o{ products : lists
  products ||--o{ price_history : logs
  orders ||--|{ order_items : contains
  products ||--o{ order_items : "sold as"
  orders ||--o| deliveries : "delivered by"
  delivery_partners |o--o{ deliveries : carries
  stores ||--o{ complaints : receives
  complaints |o--o| penalties : "leads to"
  online_platforms ||--o{ online_products : sells
  online_products ||--o{ online_prices : "priced at"
```

| Technique | Where it is used |
|---|---|
| Transactions and row locks | `place_order` saves the order, its items and the new stock together, so the last item can't be sold twice |
| `FOR UPDATE SKIP LOCKED` | `assign_partner` gives two simultaneous orders two different partners |
| Spatial index (GiST) | Shops and delivery partners within a distance |
| Trigram index (GIN) | Product search that tolerates typos |
| Triggers | Price history, notifications, role checks and profile creation at sign-up |
| Views | Complaints in the last 90 days, and the current price in each online app |
| Row-level security | On for every table, with no public policies |

The full diagram is in [docs/er-diagram.md](docs/er-diagram.md), and every function and query is in the [SQL reference](docs/sql-queries.md).

## Getting started

| You need | Notes |
|---|---|
| Python 3.11 or newer | For the API |
| Node.js 22 or newer | For the website and the database tests |
| [Supabase](https://supabase.com) project | Free plan. The project URL and keys are under **Project Settings → API**. |
| [OpenRouter](https://openrouter.ai) key | Free, and optional. Create it at [openrouter.ai/keys](https://openrouter.ai/keys). `backend/.env.example` lists free models to start with. |

### 1. Database

Run these files in the Supabase SQL editor, in this order:

```text
supabase/schema.sql → functions.sql → seed.sql → online.sql → online_seed.sql
```

### 2. API

Copy `backend/.env.example` to `backend/.env`, fill it in, then run:

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate          # macOS and Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

The API runs at http://localhost:8000, with interactive documentation at http://localhost:8000/docs.

### 3. Website

Copy `frontend/.env.example` to `frontend/.env`, fill it in, then run:

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173.

> [!TIP]
> On Windows, keep the project outside OneDrive, for example in `C:\dev\kadai`. OneDrive moves files from `.venv` and `node_modules` to the cloud, which makes Python and Node hang.

## Configuration

| Variable | File | Purpose |
|---|---|---|
| `SUPABASE_URL` | `backend/.env` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `backend/.env` | Full database access. **Backend only: never in the website or in git.** |
| `OPENROUTER_API_KEY` | `backend/.env` | OpenRouter key. Without it, the fallbacks are used. |
| `OPENROUTER_MODEL` | `backend/.env` | One model, or several separated by commas, tried in order |
| `FRONTEND_ORIGINS` | `backend/.env` | Website addresses allowed to call the API (needed once deployed) |
| `VITE_API_URL` | `frontend/.env` | API address |
| `VITE_SUPABASE_URL` | `frontend/.env` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `frontend/.env` | Public key, used only for login |

## API

| Area | Main endpoints | Access |
|---|---|---|
| Search and shops | `GET /search`, `GET /stores/{id}`, `GET /stores/{id}/products` | Public |
| Basket | `POST /basket/compare` | Public |
| Online prices | `POST /online/prices` | Customer |
| Orders | `POST /orders`, `GET /orders/mine`, `PUT /orders/{id}/status` | Customer, shopkeeper, delivery partner |
| Shop management | `POST /stores`, `POST /products/parse`, `PATCH /products/{id}` | Shopkeeper |
| Delivery | `PUT /delivery/me`, `GET /delivery/jobs` | Delivery partner |
| Complaints | `POST /complaints`, `PUT /admin/complaints/{id}`, `POST /admin/penalties` | Customer, administrator |
| Insights | `GET /insights` | Public |
| Health | `GET /health`, `GET /health/ready` | Public |

The running API documents every endpoint, parameter and response at `/docs`.

## Tests

| Part | Run in | Command |
|---|---|---|
| API | `backend/` | `ruff check .` and `pytest --cov=app` |
| Website | `frontend/` | `npm run lint`, `npm test` and `npm run build` |
| Database | `supabase/tests/` | `npm ci`, then `npm test` |

The tests never call OpenRouter: its replies are simulated, including timeouts and wrong answers. The database tests load the real schema, functions and seed data into a temporary Postgres inside Node, so they need no server and no Docker.

## CI/CD

Every pull request runs all the checks above. A push to `main` runs them again and, if they pass, deploys the API and then the website to Render and waits until the new commit answers. Setup is in the [deployment guide](docs/deploy.md).

## Security

- The Supabase service role key and the OpenRouter key exist only on the API server. The website holds only the public key.
- Row-level security is on for every table, so the public key can't read any data.
- Roles are checked by the API and again by database triggers. Nobody can sign up as an administrator.

To report a vulnerability, see the [security policy](.github/SECURITY.md).

## Project structure

```text
kadai/
├── .github/            CI/CD pipeline, contributing guide, security policy
├── backend/
│   ├── app/ai.py       OpenRouter requests, checks and fallbacks
│   ├── app/routes/     HTTP endpoints, one file per group
│   ├── app/services/   business rules: basket, best plan, orders, penalties
│   └── tests/
├── frontend/
│   ├── src/pages/      one file per screen
│   ├── src/components/ shared parts, basket and 3D dashboard
│   └── tests/
├── supabase/           schema, functions, seed data and SQL tests
├── docs/               architecture, data model, SQL reference, deployment
└── render.yaml         hosting for the API and the website
```

## Hosting and limits

Kadai runs on free plans. Limits were checked in January 2027 and can change.

| Service | Used for | Free plan |
|---|---|---|
| [Supabase](https://supabase.com) | Database and login | 500 MB database, 50,000 monthly users. Pauses after 1 week without use. |
| [Render](https://render.com) | Hosting | 750 hours a month. The API sleeps after 15 minutes without visits and takes about a minute to wake. |
| [GitHub](https://github.com) | Code and CI/CD | Actions are free for public repositories, about 2,000 minutes a month for private ones. |
| [OpenRouter](https://openrouter.ai) | Language models | 20 requests a minute and 50 a day with models ending in `:free`. |
| [OpenStreetMap](https://www.openstreetmap.org) | Map images | No account needed. Not meant for heavy traffic. |

## Documentation

| Document | Contents |
|---|---|
| [Architecture](docs/architecture.md) | How the parts fit together, and why |
| [ER diagram](docs/er-diagram.md) | Tables, keys and normalisation notes |
| [SQL reference](docs/sql-queries.md) | Functions, triggers, views and indexes |
| [Database setup](supabase/README.md) | Run order, administrator accounts and resetting the data |
| [Deployment](docs/deploy.md) | GitHub Actions and Render, step by step |
| [Contributing](.github/CONTRIBUTING.md) | Workflow, rules and code style |
