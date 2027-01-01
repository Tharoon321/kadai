# Kadai — SQL reference

Every important SQL object and query in the project, one line each. Files: `supabase/schema.sql`, `supabase/functions.sql`, `supabase/seed.sql`.
All of it runs on Supabase Postgres with the PostGIS and pg_trgm extensions.

## 1. Extensions

| Statement | What it does |
|---|---|
| `create extension postgis with schema extensions` | Adds the `geography` type and distance functions (`ST_DWithin`, `ST_Distance`, `<->`). |
| `create extension pg_trgm with schema extensions` | Adds trigram similarity (`similarity`, `word_similarity`, `%`, `<%`) for typo-tolerant search. |

## 2. Indexes

| Index | What it does |
|---|---|
| `stores_location_idx` (GIST on `stores.location`) | Makes "shops within X km" (`ST_DWithin`) fast. |
| `delivery_partners_location_idx` (GIST) | Makes "nearest free partner" fast, including the KNN `<->` ordering. |
| `products_name_trgm_idx` (GIN, `gin_trgm_ops` on `name_normalized`) | Lets `%` and `<%` fuzzy matches use an index instead of scanning every product. |
| `deliveries_one_active_per_partner` (partial UNIQUE where status is assigned/picked_up) | A partner can't hold two active deliveries. |
| `products_store_name_unit_key` (UNIQUE) | A shop lists each product in each pack size only once. |
| `orders_customer_idx`, `orders_store_idx`, `complaints_store_status_idx`, `notifications_user_idx`, `price_history_product_idx`, `penalties_store_idx` | B-tree indexes for the lists the app shows most (my orders, a shop's orders, complaint counts, unread notifications). |

## 3. View

| View | What it does |
|---|---|
| `store_complaint_stats` | Approved complaints per store in the last 90 days (0 if none), via `LEFT JOIN` + `COUNT`; the penalty tier is based on it. |

```sql
select s.store_id, s.name as store_name, s.status,
       count(c.complaint_id) as approved_last_90_days, max(c.created_at) as latest_complaint_at
from stores s
left join complaints c
       on c.store_id = s.store_id and c.status = 'approved'
      and c.created_at >= now() - interval '90 days'
group by s.store_id;   -- name and status depend on the PK, so they need not be grouped
```

## 4. Triggers

| Trigger (function) | When | What it does |
|---|---|---|
| `products_set_updated_at` (`set_updated_at`) | BEFORE UPDATE on products | Sets `updated_at = now()` on every change. |
| `products_log_price_change` (`log_price_change`) | AFTER UPDATE OF price, `WHEN (old.price is distinct from new.price)` | Writes the old and new price to `price_history`. |
| `on_auth_user_created` (`handle_new_user`, SECURITY DEFINER) | AFTER INSERT on auth.users | Creates the profile from signup data; never lets anyone sign up as admin; adds a `delivery_partners` row for partners. |
| `stores_owner_must_be_shopkeeper` (`require_role('owner_id','shopkeeper')`) | BEFORE INSERT/UPDATE OF owner_id | Rejects a store owner who is not a shopkeeper. |
| `delivery_partners_must_be_delivery` (`require_role`) | BEFORE INSERT/UPDATE | Only users with role delivery can be partners. |
| `complaints_resolver_must_be_admin` (`require_role`) | BEFORE INSERT/UPDATE OF resolved_by | Only admins can decide complaints. |
| `penalties_applier_must_be_admin` (`require_role`) | BEFORE INSERT/UPDATE OF applied_by | Only admins can apply penalties. |
| `orders_notify` (`notify_order_change`) | AFTER INSERT or UPDATE OF status on orders | Tells the shop owner about new orders and the customer about every status change. |

`require_role` is one generic trigger function reused four times, with the column and role passed as trigger arguments (`TG_ARGV`).

## 5. Helper functions

| Function | What it does |
|---|---|
| `is_open_now(open, close)` | True if the shop is open right now in Asia/Kolkata time, including shops open past midnight. |
| `is_store_visible(status, suspended_until)` | True for active/warned shops and for suspensions that have ended, so suspensions expire without a scheduled job. |
| `get_stores(p_store_id, p_owner_id)` | Stores with `lat`/`lng` (`ST_Y`/`ST_X`), `is_open` and `is_visible` worked out, for the API. |
| `get_partner(p_partner_id)` | A delivery partner's duty status and saved position as `lat`/`lng`, so the app can show their pin on the map. |

## 6. Search and basket

| Function | What it does |
|---|---|
| `search_nearby(p_query, p_lat, p_lng, p_radius_km, p_sort_by)` | In-stock products in visible shops within the radius whose name matches the query even with typos, sorted by distance or price; closed shops kept with `is_open = false`. |
| `compare_basket(p_items, p_lat, p_lng, p_radius_km, p_qty)` | For each nearby shop: the best match for every basket item, the missing items and the total; shops with the most items first, then cheapest, then nearest. |

Core of `search_nearby`:

```sql
where (p.name_normalized % v_query            -- whole name is similar (typos: "tomoto")
       or v_query <% p.name_normalized)       -- query matches a word ("milk" in "toned milk")
  and p.quantity > 0
  and is_store_visible(s.status, s.suspended_until)
  and st_dwithin(s.location, v_here, p_radius_km * 1000)   -- metres, uses the GIST index
order by case when p_sort_by = 'price' then p.price end,
         st_distance(s.location, v_here), p.price
```

Core of `compare_basket`: a **LATERAL join** picks the single best product per shop per item:

```sql
from nearby n cross join wanted w
left join lateral (
  select p.product_id, p.name_raw, p.unit, p.price
  from products p
  where p.store_id = n.store_id and p.quantity >= w.qty
    and (p.name_normalized % w.item or w.item <% p.name_normalized)
  order by similarity(p.name_normalized, w.item) desc, p.price
  limit 1
) m on true
```

### Market dashboard

| Function | What it does |
|---|---|
| `platform_insights(p_lat, p_lng)` | Everything the `/insights` page shows, as one JSON value: totals, each shop's position, stock and number of best prices, and the items with the widest price gap. Returns public facts only. |

It uses window functions to compare each price with the same item in other shops (`min(price) over (partition by name_normalized, unit)`), then counts how often each shop has the lowest one.

## 7. Delivery partners

| Function | What it does |
|---|---|
| `nearest_available_partner(p_store_id, p_radius_km)` | The closest on-duty partner with no active delivery, ordered with the PostGIS KNN operator `<->`. |
| `assign_partner(p_order_id, p_radius_km)` | Creates the order's `deliveries` row and gives it to the nearest free partner, marks them busy and notifies them; returns NULL (row stays unassigned) if nobody is free. |

The locking line in `assign_partner`, so two orders placed at the same moment never get the same partner:

```sql
order by dp.location <-> s.location
limit 1
for update of dp skip locked;
```

## 8. Transactions

Each of these runs as **one transaction**: if any statement fails, everything is rolled back.

| Function | What it does |
|---|---|
| `place_order(p_customer_id, p_store_id, p_delivery_mode, p_product_ids, p_qty)` | Checks the shop is visible and open, locks the product rows (`FOR UPDATE`, in id order to avoid deadlocks), rejects low stock, inserts `orders` + `order_items`, lowers stock, and assigns a partner for app delivery. |
| `set_order_status(p_order_id, p_from, p_to)` | Moves the order only if it is still in `p_from` (no lost updates); on cancel puts stock back; keeps the delivery row and partner availability in step. |
| `resolve_complaint(p_complaint_id, p_admin_id, p_status)` | Approves or dismisses a pending complaint once and notifies the customer. |
| `apply_penalty(p_store_id, p_complaint_id, p_type, p_admin_id, p_fine_amount, p_suspend_days)` | Locks the store, records the penalty, changes the store status (never to a milder one), takes a fine from the wallet and notifies the owner. |
| `reinstate_store(p_store_id)` | Makes a warned, suspended or blocked store active again and notifies the owner. |

## 9. Queries the backend sends (through Supabase's REST API)

| Where | Query | What it does |
|---|---|---|
| `GET /search` | `rpc search_nearby(...)` | Product search. |
| `GET /insights` | `rpc platform_insights()` | The market dashboard, cached by the API for 30 seconds. |
| `POST /basket/compare` | `rpc compare_basket(...)` | Basket comparison. |
| `POST /orders` | `rpc place_order(...)` | Places an order as one transaction. |
| `PUT /orders/{id}/status` | `rpc set_order_status(...)` | Status change as one transaction (the rules for who may do what are checked in Python first). |
| `GET /orders/mine` | `select ... from orders where customer_id = ? order by created_at desc` | A customer's orders (shops filter by `store_id in (...)`). |
| `GET /orders/{id}` | `select product_id, qty, unit_price, products(name_raw, unit) from order_items where order_id = ?` | Order lines joined to product names. |
| `POST /complaints` | `select price from products where product_id = ?`, then `insert into complaints ...` | Stores the price Kadai showed, read from the database. |
| `GET /admin/complaints` | `select * from store_complaint_stats where store_id in (...)` | Complaint counts behind the suggested penalty tier. |
| `POST /admin/penalties` | `rpc apply_penalty(...)` | Applies the penalty as one transaction. |
| `GET /products/{id}/price-history` | `select old_price, new_price, changed_at from price_history where product_id = ? order by changed_at desc` | A product's price history. |
| `GET /notifications` | `select ... from notifications where user_id = ? order by created_at desc limit 50` plus an exact count of unread | The bell and the notifications page. |

## 10. Security

| Statement | What it does |
|---|---|
| `alter table ... enable row level security` (all 11 tables, no policies) | The public anon key in the frontend can't read or write any table; only the backend's service role key can. |
| `create view ... with (security_invoker = true)` | The view runs with the caller's permissions, so it can't be used to get around RLS. |
| `set search_path = public, extensions` on every function | Functions always find the right tables and can't be tricked by another schema. |
