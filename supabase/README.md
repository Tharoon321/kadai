# Kadai database (Supabase)

| File | What it does |
|---|---|
| `schema.sql` | Extensions, the 11 tables with all constraints, indexes, the `store_complaint_stats` view, row-level security |
| `functions.sql` | Triggers, helper functions, `get_stores`, `get_partner`, `search_nearby`, `nearest_available_partner`, `place_order`, `assign_partner`, `set_order_status`, `resolve_complaint`, `apply_penalty`, `reinstate_store`, `platform_insights`, order notification trigger |
| `seed.sql` | 10 shops around VIT Chennai, 17–20 products each, 3 delivery partners |
| `online.sql` | Online apps: 3 tables, the `online_current_prices` view, `compare_basket` (shops and apps together), `report_online_price` |
| `online_seed.sql` | **Sample** fees and prices for 6 online apps. Not their real prices. |
| `tests/` | Runs the five files above on a temporary Postgres and checks the results: `npm ci`, then `npm test` |

## Run order

In the Supabase dashboard, go to **SQL Editor**, open a **New query** for each file, paste it in and click **Run**:

1. `schema.sql`
2. `functions.sql`
3. `seed.sql`
4. `online.sql`
5. `online_seed.sql`

Then run the quick check at the bottom of this page.

- Run `schema.sql` and `seed.sql` once, on an empty database. Running them again gives "already exists" or duplicate-key errors.
- `functions.sql`, `online.sql` and `online_seed.sql` can be run again at any time. `online_seed.sql` then replaces the sample prices and keeps the ones customers added. If you change a function's parameters or output columns, drop it first (for example `drop function search_nearby;`), because `create or replace` can't change those.
- `seed.sql` adds the 3 delivery partners to `auth.users` with no password, so nobody can log in as them. They show up under **Authentication → Users** as `partner1@kadai.test` to `partner3@kadai.test`.

## Creating an admin

Nobody can sign up as an admin. Sign up normally, then run this in the SQL editor:

```sql
update profiles set role = 'admin'
where user_id = (select id from auth.users where email = '<admin email>');
```

## Starting over

This deletes **all** Kadai data. Run it, then run the five files again.

```sql
drop view if exists store_complaint_stats, online_current_prices;
drop table if exists online_prices, online_products, online_platforms, notifications, deliveries, delivery_partners, penalties, complaints,
  order_items, orders, price_history, products, stores, profiles cascade;
delete from auth.users where email like '%@kadai.test';
```

Drop the tables before deleting the users. Otherwise an order placed by a seeded partner blocks the delete.

## Checking the database

`tests/` covers search, baskets, orders, delivery, complaints, penalties and the dashboard. For a quick check in the SQL editor:

```sql
select product_name, store_name, price, distance_km
from search_nearby('tomoto', 12.84, 80.15, 5, 'price');
```

It returns three tomato listings, cheapest first (28, 30 and 34), despite the typo.

Every function, trigger, view and index is described in the [SQL reference](../docs/sql-queries.md).
