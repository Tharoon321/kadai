# Architecture

## Overview

```mermaid
flowchart LR
  user([Browser])
  subgraph render [Render]
    web[Website<br/>React, static files]
    api[API<br/>FastAPI]
  end
  subgraph supabase [Supabase]
    auth[Auth]
    db[(PostgreSQL<br/>PostGIS, pg_trgm)]
  end
  ai[OpenRouter]
  osm[OpenStreetMap]

  user -- loads --> web
  user -- logs in, anon key --> auth
  user -- requests + login token --> api
  user -- map images --> osm
  api -- checks token --> auth
  api -- service role key --> db
  api -. text only, optional .-> ai
```

The browser uses Supabase only to log in. All data goes through the API, which is the only part with the service role key. Row-level security is on for every table with no public policies, so the anon key can't read any data.

## Backend

| Module | Responsibility |
|---|---|
| `main.py` | Creates the app and registers the routes |
| `config.py` | Settings from environment variables |
| `errors.py` | Turns database errors into clear answers: 400, 409, or 503 during an outage |
| `auth.py` | Checks the login token and the role |
| `db.py` | The Supabase client |
| `ai.py` | OpenRouter calls, with time limits and fallbacks |
| `routes/` | HTTP: input checks, permissions, responses |
| `services/` | Business rules as plain functions, tested without a database |

A request goes through route, then service, then SQL function. Anything that changes several tables (an order, a status, a penalty) is one SQL function, so it is one transaction.

## How an order flows

1. **Search.** `search_nearby` finds shops within the radius (PostGIS) whose product names resemble the word (pg_trgm). The AI may first translate the word, such as `thakkali` to `tomato`. Blocked and suspended shops are left out.
2. **Order.** `place_order` saves the order, its items and the lower stock in one transaction. If one item has run out, nothing is saved.
3. **Deliver.** For app delivery, `assign_partner` picks the nearest free partner and locks that row, so two orders can't get the same person.
4. **Track.** Each step runs `set_order_status`, and a trigger notifies the customer.
5. **Complain.** If the shop charged more than Kadai showed, the customer reports it and an admin decides. The suggested penalty depends on approved complaints in the last 90 days: 1 is a warning, 2 a ₹500 fine, 3 a 7-day suspension, 4 or more a block.

## Decisions

| Decision | Reason | Trade-off |
|---|---|---|
| Multi-step writes live in SQL functions | Supabase's REST interface can't hold a transaction open across requests | Logic sits in two languages, so the SQL has its own tests |
| The AI result is always optional | Free models are rate-limited and sometimes fail | Without AI, Tamil words only match if a shop used that word |
| Roles are stored in `profiles` and checked by the API and by triggers | The database stays correct even if the API has a bug | A few extra checks on each write |
| A suspension ends by comparing dates when reading | No scheduled job to run or to fail | Every shop query must use `is_store_visible` |
| `/insights` is cached for 30 seconds | The dashboard is public and its query reads every product | Figures can be 30 seconds old |
| Each page's code loads when the page is first opened | The home page needs neither the map (150 kB) nor the 3D code (980 kB) | A short wait the first time a page opens |
| Words the AI has cleaned are remembered until the API restarts | Free models allow few requests a day, and people search for the same things | A poor AI answer also stays until the restart |

## Health checks

| Endpoint | Meaning | Used by |
|---|---|---|
| `GET /health` | The server is running, and which commit it runs. Doesn't touch the database. | Render, the pipeline |
| `GET /health/ready` | The server can also read the database. Returns 503 if not. | People and uptime monitors |

They are separate on purpose: if Render restarted the API whenever the database was down, an outage would become a restart loop.

## Pipeline

```mermaid
flowchart LR
  push[Push or pull request] --> be[Backend<br/>ruff, pytest]
  push --> fe[Frontend<br/>eslint, tests, build]
  push --> sql[Database<br/>SQL tests]
  be & fe & sql --> gate{All passed<br/>and on main?}
  gate -- yes --> api[Deploy API<br/>wait for the commit]
  api --> web[Deploy website<br/>wait for the commit]
```

SQL changes are not deployed automatically. Run the changed file in the Supabase SQL editor **before** merging, so the new API never calls a function that doesn't exist yet.
