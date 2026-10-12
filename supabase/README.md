# Kadai database (Supabase)

| File | What it does |
|---|---|
| `schema.sql` | Extensions, the 11 tables with all constraints, indexes, the `store_complaint_stats` view, row-level security |
| `functions.sql` | Triggers, helper functions, `get_stores`, `search_nearby`, `compare_basket`, `nearest_available_partner`, `place_order`, `assign_partner`, `set_order_status`, `resolve_complaint`, `apply_penalty`, `reinstate_store`, order notification trigger |
| `seed.sql` | 10 shops around VIT Chennai, 17–20 products each, 3 delivery partners |

## Run order

In the Supabase dashboard, go to **SQL Editor**, open a **New query** for each file, paste it in and click **Run**:

1. `schema.sql`
2. `functions.sql`
3. `seed.sql`

Then run the test queries at the bottom of this page.

- Run `schema.sql` and `seed.sql` once, on an empty database. Running them again gives "already exists" or duplicate-key errors.
- `functions.sql` can be run again at any time. If you change a function's parameters or output columns, drop it first (for example `drop function search_nearby;`), because `create or replace` can't change those.
- `seed.sql` adds the 3 delivery partners to `auth.users` with no password, so nobody can log in as them. They show up under **Authentication → Users** as `partner1@kadai.test` to `partner3@kadai.test`.

## Where each graded feature is

| Feature | Where |
|---|---|
| PK, FK, UNIQUE, CHECK | Every table in `schema.sql`. Includes multi-column CHECKs (`orders_mode_status_check`, `deliveries_partner_check`) and composite FKs that check a complaint's product, and a penalty's complaint, belong to the same store |
| GIST indexes | `stores_location_idx`, `delivery_partners_location_idx` |
| pg_trgm GIN index | `products_name_trgm_idx` on `products.name_normalized` |
| Partial unique index | `deliveries_one_active_per_partner`: one active delivery per partner |
| Triggers | `products_set_updated_at`, `products_log_price_change`, `on_auth_user_created`, `orders_notify`, four role-check triggers using `require_role` |
| SQL functions | `search_nearby`, `compare_basket`, `nearest_available_partner` |
| Transactions | `place_order`: order + order_items + stock update (+ partner for app delivery), all or nothing, with row locks. `assign_partner`: locks the partner with `FOR UPDATE SKIP LOCKED` so two orders can't get the same one. `set_order_status`: status + stock return on cancel + delivery row + partner freed, together. `apply_penalty`: penalty row + store status + wallet fine + owner notification, together, with the store row locked |
| View | `store_complaint_stats` |
| Security | Row-level security on every table; only the backend's service key can read or write |

## Starting over

This deletes **all** Kadai data. Run it, then run the three files again.

```sql
drop view if exists store_complaint_stats;
drop table if exists notifications, deliveries, delivery_partners, penalties, complaints,
  order_items, orders, price_history, products, stores, profiles cascade;
delete from auth.users where email like '%@kadai.test';
```

Drop the tables before deleting the users. Otherwise an order placed by a seeded partner blocks the delete.

---

## Test queries

Run these one at a time in the SQL editor. All of them search from VIT Chennai: latitude 12.84, longitude 80.15. Distances are approximate, so small differences are fine.

### 1. Plain search, nearest first

```sql
select product_name, store_name, price, distance_km, is_open
from search_nearby('tomato', 12.84, 80.15, 5, 'distance');
```

Expect 3 rows, in this order:

| store_name | price | distance_km |
|---|---|---|
| Pasumai Vegetables | 30.00 | ≈ 1.3 |
| Uzhavan Fresh Vegetables | 28.00 | ≈ 1.9 |
| Sri Lakshmi Provision Store | 34.00 | ≈ 2.4 |

### 2. Same search, cheapest first

```sql
select product_name, store_name, price, distance_km
from search_nearby('tomato', 12.84, 80.15, 5, 'price');
```

Expect the order Uzhavan (28), Pasumai (30), Sri Lakshmi (34).

### 3. Typos still match

```sql
select product_name, store_name, price, match_score
from search_nearby('tomoto', 12.84, 80.15, 5, 'price');

select product_name, store_name, price, match_score
from search_nearby('paracetmol', 12.84, 80.15, 5, 'price');

select product_name, store_name, price, match_score
from search_nearby('batery', 12.84, 80.15, 5, 'price');
```

- `tomoto` gives the same 3 tomato rows, with `match_score` around 0.4 instead of 1.
- `paracetmol` gives 4 rows: the 500 mg and 650 mg strips at Arogya Medicals and Nalam Pharmacy, cheapest first (16, 18, 30, 32).
- `batery` gives 5 rows: AA and AAA batteries at Velu (18, 19), Thangam (20, 20) and Sri Lakshmi (22).

### 4. A part of the name matches

```sql
select product_name, store_name, price
from search_nearby('milk', 12.84, 80.15, 5, 'price');
```

Expect "Paal (Toned Milk)" at Sri Lakshmi (25) and "Toned Milk" at Annai (26).

### 5. Smaller radius

```sql
select product_name, store_name, price, distance_km
from search_nearby('tomato', 12.84, 80.15, 2, 'distance');
```

Expect 2 rows. Sri Lakshmi (2.4 km) is now outside the radius.

### 6. Out-of-stock products are hidden

```sql
select product_name, store_name, price
from search_nearby('lab coat', 12.84, 80.15, 5, 'price');
```

Expect only Campus Corner (330). Ezhuthu Stationery lists a lab coat but has 0 in stock.

### 7. Closed stores still show, with is_open = false

Look at `is_open` in test 1:

- Uzhavan Fresh Vegetables is open 06:00–14:00, so after 2 PM it shows `false` but is still listed.
- Arogya Medicals is open 07:00–01:00 (past midnight). At 00:30 it shows `true`.

### 8. Blocked and suspended stores are hidden

```sql
-- block Uzhavan: it disappears from the tomato search
update stores set status = 'blocked' where name = 'Uzhavan Fresh Vegetables';
select store_name, price from search_nearby('tomato', 12.84, 80.15, 5, 'price');

-- suspend it for 7 days: still hidden
update stores set status = 'suspended', suspended_until = now() + interval '7 days'
where name = 'Uzhavan Fresh Vegetables';
select store_name, price from search_nearby('tomato', 12.84, 80.15, 5, 'price');

-- pretend the suspension ended a minute ago: it shows again, with no job needed
update stores set suspended_until = now() - interval '1 minute'
where name = 'Uzhavan Fresh Vegetables';
select store_name, price from search_nearby('tomato', 12.84, 80.15, 5, 'price');

-- put it back
update stores set status = 'active', suspended_until = null
where name = 'Uzhavan Fresh Vegetables';
```

The first two searches return 2 rows (no Uzhavan). The third returns 3.

### 9. Bad input gives a clear error

```sql
select * from search_nearby('tomato', 12.84, 80.15, 5, 'rating');
```

Expect the error `sort_by must be distance or price, got rating`.

---

## Other checks

### Basket compare

```sql
select store_name, items_found, items_missing, basket_total, distance_km
from compare_basket(array['tomato', 'onion', 'toned milk', 'eggs'], 12.84, 80.15, 5);
```

Expect 4 rows:

| store_name | items_found | items_missing | basket_total |
|---|---|---|---|
| Sri Lakshmi Provision Store | 4 | {} | 173.00 |
| Uzhavan Fresh Vegetables | 2 | {"toned milk",eggs} | 64.00 |
| Pasumai Vegetables | 2 | {"toned milk",eggs} | 68.00 |
| Annai Kirana Stores | 2 | {tomato,onion} | 104.00 |

Sri Lakshmi comes first because it is the only shop with everything.

### Nearest available delivery partner

```sql
-- Annai Kirana: Selvi M, about 0.6 km away
select * from nearest_available_partner(
  (select store_id from stores where name = 'Annai Kirana Stores'));

-- Thangam Hardwares: Arun is closer but off duty, so Karthik R, about 2.4 km
select * from nearest_available_partner(
  (select store_id from stores where name = 'Thangam Hardwares'));
```

### Placing an order (transaction)

The store must be open (Annai is open 07:00–22:00). A seeded partner stands in as the customer.

```sql
-- works: returns the new order_id; Annai's sugar stock goes from 60 to 58
select place_order(
  'a0000000-0000-4000-8000-000000000001',
  (select store_id from stores where name = 'Annai Kirana Stores'),
  'pickup',
  array[(select p.product_id from products p join stores s using (store_id)
         where s.name = 'Annai Kirana Stores' and p.name_normalized = 'sugar')],
  array[2]);

-- fails with "not enough stock", and nothing is written:
-- orders still has 1 row and sugar is still 58
select place_order(
  'a0000000-0000-4000-8000-000000000001',
  (select store_id from stores where name = 'Annai Kirana Stores'),
  'pickup',
  array[(select p.product_id from products p join stores s using (store_id)
         where s.name = 'Annai Kirana Stores' and p.name_normalized = 'sugar')],
  array[1000]);

select count(*) from orders;
select quantity from products p join stores s using (store_id)
where s.name = 'Annai Kirana Stores' and p.name_normalized = 'sugar';
```

### App delivery: partner assigned, busy, then freed

Annai must be open. Selvi is the nearest free partner to Annai.

```sql
-- place an app-delivery order; it gets a partner in the same transaction
select place_order(
  'a0000000-0000-4000-8000-000000000001',
  (select store_id from stores where name = 'Annai Kirana Stores'),
  'app_delivery',
  array[(select p.product_id from products p join stores s using (store_id)
         where s.name = 'Annai Kirana Stores' and p.name_normalized = 'salt')],
  array[1]);

-- Selvi is now assigned and no longer available
select d.order_id, d.status, pr.full_name, dp.is_available
from deliveries d
join delivery_partners dp on dp.partner_id = d.partner_id
join profiles pr on pr.user_id = d.partner_id
order by d.order_id desc limit 1;
```

Walk that **same order** to delivered, one step per line. Every line finds the newest app-delivery order by itself, so there's no ID to type. Run the lines one at a time, in this order:

```sql
select set_order_status((select max(order_id) from orders where delivery_mode = 'app_delivery'), 'placed', 'confirmed');
select set_order_status((select max(order_id) from orders where delivery_mode = 'app_delivery'), 'confirmed', 'packed');
select set_order_status((select max(order_id) from orders where delivery_mode = 'app_delivery'), 'packed', 'picked_up');
select set_order_status((select max(order_id) from orders where delivery_mode = 'app_delivery'), 'picked_up', 'out_for_delivery');
select set_order_status((select max(order_id) from orders where delivery_mode = 'app_delivery'), 'out_for_delivery', 'delivered');
```

Run the deliveries query again: status `delivered` and Selvi's `is_available` is `true` again.

Running a line twice, or out of order, fails on purpose with "order ... is no longer ...". The second argument must be the order's **current** status: the function refuses to move an order that has changed since you looked. To see where every order is:

```sql
select order_id, delivery_mode, status from orders order by order_id;
```

### Price history trigger

```sql
update products set price = 32
where name_normalized = 'tomato'
  and store_id = (select store_id from stores where name = 'Pasumai Vegetables');

select * from price_history order by changed_at desc;
```

Expect one row: `old_price` 30.00, `new_price` 32.00. That product's `updated_at` also changes. Set it back with `price = 30`, which adds a second row.

### Complaint stats view

```sql
select * from store_complaint_stats order by store_id;
```

Expect 10 rows, all with `approved_last_90_days` = 0. There are no complaints yet.

### Complaints and penalties

Needs an admin account. Create one in **Authentication → Users**, then:

```sql
update profiles set role = 'admin', full_name = 'Kadai Admin'
where user_id = (select id from auth.users where email = 'admin@kadai.test');
```

Add two complaints about Pasumai's tomatoes, approve one and dismiss the other. A seeded partner stands in as the customer.

```sql
insert into complaints (customer_id, store_id, product_id, claimed_price, app_price_at_time, ai_note)
select 'a0000000-0000-4000-8000-000000000001', p.store_id, p.product_id, 36, p.price, 'test'
from products p join stores s using (store_id)
where s.name = 'Pasumai Vegetables' and p.name_normalized = 'tomato';
-- run the insert above twice, then:

select resolve_complaint(min(complaint_id), (select id from auth.users where email = 'admin@kadai.test'), 'approved') from complaints;
select resolve_complaint(max(complaint_id), (select id from auth.users where email = 'admin@kadai.test'), 'dismissed') from complaints;
select * from store_complaint_stats where store_name = 'Pasumai Vegetables';  -- approved_last_90_days = 1
```

Fine the store Rs 500 for the approved complaint. The penalty, the store status and the wallet change together:

```sql
select apply_penalty(
  (select store_id from stores where name = 'Pasumai Vegetables'),
  (select min(complaint_id) from complaints),
  'fine',
  (select id from auth.users where email = 'admin@kadai.test'),
  500);

select name, status, wallet_balance from stores where name = 'Pasumai Vegetables';
-- status 'warned', wallet_balance 500.00
```

Running the same `apply_penalty` again fails: one penalty per complaint. Trying to penalise with the dismissed complaint (`max(complaint_id)`) fails too. Customer notifications for both decisions are in `notifications`.

Put the store back afterwards:

```sql
update stores set status = 'active', wallet_balance = 1000 where name = 'Pasumai Vegetables';
```
