-- =====================================================================
-- Kadai: functions.sql
-- Triggers, helper functions, search, basket compare, partner lookup and
-- the place_order transaction. Run after schema.sql. Safe to run again:
-- everything uses "create or replace".
--
-- Function parameters start with p_ so they never clash with column
-- names inside the queries.
-- =====================================================================

set search_path = public, extensions;


-- =====================================================================
-- Triggers
-- =====================================================================

-- Keeps products.updated_at current on every update.
create or replace function set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger products_set_updated_at
  before update on products
  for each row execute function set_updated_at();


-- Writes a price_history row whenever a product's price changes.
create or replace function log_price_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  insert into price_history (product_id, old_price, new_price)
  values (new.product_id, old.price, new.price);
  return null;  -- AFTER trigger: the return value is ignored
end;
$$;

create or replace trigger products_log_price_change
  after update of price on products
  for each row
  when (old.price is distinct from new.price)
  execute function log_price_change();


-- Checks that the user in a column has the right role.
-- Trigger arguments: column name, required role.
-- Example: a store's owner_id must be a shopkeeper.
create or replace function require_role()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_user uuid;
begin
  v_user := (to_jsonb(new) ->> tg_argv[0])::uuid;
  if v_user is not null and not exists (
       select 1 from profiles where user_id = v_user and role = tg_argv[1]) then
    raise exception '%.% must be a user with role %', tg_table_name, tg_argv[0], tg_argv[1];
  end if;
  return new;
end;
$$;

create or replace trigger stores_owner_must_be_shopkeeper
  before insert or update of owner_id on stores
  for each row execute function require_role('owner_id', 'shopkeeper');

create or replace trigger delivery_partners_must_be_delivery
  before insert or update of partner_id on delivery_partners
  for each row execute function require_role('partner_id', 'delivery');

create or replace trigger complaints_resolver_must_be_admin
  before insert or update of resolved_by on complaints
  for each row execute function require_role('resolved_by', 'admin');

create or replace trigger penalties_applier_must_be_admin
  before insert or update of applied_by on penalties
  for each row execute function require_role('applied_by', 'admin');


-- Creates a profile when someone signs up through Supabase Auth.
-- The app sends full_name, phone and role in the signup metadata.
-- Admin can't be chosen at signup; it is only set by hand in SQL.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer  -- runs as the owner, so the Auth service can write to public tables
set search_path = public
as $$
declare
  v_meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role  text  := v_meta ->> 'role';
  v_phone text  := v_meta ->> 'phone';
begin
  if v_role is null or v_role not in ('customer', 'shopkeeper', 'delivery') then
    v_role := 'customer';
  end if;

  -- a bad or already-used phone number must not block the signup
  if v_phone !~ '^[0-9]{10}$' or exists (select 1 from profiles where phone = v_phone) then
    v_phone := null;
  end if;

  insert into profiles (user_id, full_name, phone, role)
  values (
    new.id,
    coalesce(nullif(trim(v_meta ->> 'full_name'), ''),
             nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
             'Kadai user'),
    v_phone,
    v_role)
  on conflict (user_id) do nothing;

  if v_role = 'delivery' then
    insert into delivery_partners (partner_id) values (new.id)
    on conflict (partner_id) do nothing;
  end if;

  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();


-- =====================================================================
-- Helpers
-- =====================================================================

-- True if a shop with these hours is open right now, in Chennai time.
-- Handles shops that close after midnight (e.g. 07:00 to 01:00).
create or replace function is_open_now(p_open time, p_close time)
returns boolean
language sql
stable
set search_path = public
as $$
  select case
           when p_open < p_close then now_ist >= p_open and now_ist < p_close
           else now_ist >= p_open or now_ist < p_close
         end
  from (select (now() at time zone 'Asia/Kolkata')::time as now_ist) t;
$$;


-- True if a store may appear in search and take orders.
-- A suspension ends by itself once suspended_until has passed,
-- so no scheduled job is needed.
create or replace function is_store_visible(p_status text, p_suspended_until timestamptz)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_status in ('active', 'warned')
      or (p_status = 'suspended' and p_suspended_until <= now());
$$;


-- Stores with lat/lng and open/visible flags worked out, for the API.
-- Filter by one store, by owner, or pass nothing to get all stores.
create or replace function get_stores(
  p_store_id bigint default null,
  p_owner_id uuid   default null
)
returns table (
  store_id        bigint,
  owner_id        uuid,
  name            text,
  phone           text,
  address         text,
  lat             double precision,
  lng             double precision,
  open_time       time,
  close_time      time,
  status          text,
  suspended_until timestamptz,
  wallet_balance  numeric,
  created_at      timestamptz,
  is_open         boolean,
  is_visible      boolean
)
language sql
stable
set search_path = public, extensions
as $$
  select s.store_id, s.owner_id, s.name, s.phone, s.address,
         st_y(s.location::geometry),
         st_x(s.location::geometry),
         s.open_time, s.close_time, s.status, s.suspended_until,
         s.wallet_balance, s.created_at,
         is_open_now(s.open_time, s.close_time),
         is_store_visible(s.status, s.suspended_until)
  from stores s
  where (p_store_id is null or s.store_id = p_store_id)
    and (p_owner_id is null or s.owner_id = p_owner_id)
  order by s.store_id;
$$;


-- A delivery partner's duty status and saved position as lat/lng, for the API.
-- lat and lng are null until the partner saves a location.
create or replace function get_partner(p_partner_id uuid)
returns table (
  partner_id   uuid,
  is_available boolean,
  lat          double precision,
  lng          double precision
)
language sql
stable
set search_path = public, extensions
as $$
  select dp.partner_id,
         dp.is_available,
         st_y(dp.location::geometry),
         st_x(dp.location::geometry)
  from delivery_partners dp
  where dp.partner_id = p_partner_id;
$$;


-- =====================================================================
-- search_nearby: products matching a search, in visible stores within
-- the radius. Typos still match through pg_trgm.
--   p_lat, p_lng  the customer's position (the point is built as lng, lat)
--   p_sort_by     'distance' (nearest first) or 'price' (cheapest first)
-- Out-of-stock products are left out. Closed stores are kept, with
-- is_open = false, so the app can show "Closed now". At most 50 rows.
-- =====================================================================
create or replace function search_nearby(
  p_query     text,
  p_lat       double precision,
  p_lng       double precision,
  p_radius_km double precision default 5,
  p_sort_by   text default 'distance'
)
returns table (
  product_id   bigint,
  product_name text,
  unit         text,
  price        numeric,
  quantity     integer,
  store_id     bigint,
  store_name   text,
  store_phone  text,
  address      text,
  store_lat    double precision,
  store_lng    double precision,
  distance_km  numeric,
  is_open      boolean,
  match_score  real
)
language plpgsql
stable
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  v_query text      := lower(trim(p_query));
  v_here  geography := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
begin
  if v_query is null or v_query = '' then
    raise exception 'search query is empty';
  end if;
  if p_sort_by is null or p_sort_by not in ('distance', 'price') then
    raise exception 'sort_by must be distance or price, got %', p_sort_by;
  end if;
  if p_radius_km is null or p_radius_km <= 0 or p_radius_km > 50 then
    raise exception 'radius_km must be more than 0 and at most 50, got %', p_radius_km;
  end if;

  return query
  select p.product_id,
         p.name_raw,
         p.unit,
         p.price,
         p.quantity,
         s.store_id,
         s.name,
         s.phone,
         s.address,
         st_y(s.location::geometry),
         st_x(s.location::geometry),
         round((st_distance(s.location, v_here) / 1000)::numeric, 2),
         is_open_now(s.open_time, s.close_time),
         -- whole-name similarity, or how well the query matches part of the name
         -- ("milk" inside "toned milk"); 1 = exact
         greatest(similarity(p.name_normalized, v_query),
                  word_similarity(v_query, p.name_normalized))
  from products p
  join stores s on s.store_id = p.store_id
  where (p.name_normalized % v_query           -- similar whole name (typos)
         or v_query <% p.name_normalized)      -- query matches a word in the name
    and p.quantity > 0
    and is_store_visible(s.status, s.suspended_until)
    and st_dwithin(s.location, v_here, p_radius_km * 1000)  -- metres; uses the GIST index
  order by
    case when p_sort_by = 'price' then p.price end,
    st_distance(s.location, v_here),
    p.price
  limit 50;
end;
$$;


-- =====================================================================
-- compare_basket: for each visible store within the radius, the best
-- match for every basket item, what is missing, and the total.
-- Stores with the most items come first (so complete baskets first),
-- then the cheapest, then the nearest.
--   p_items  item names, e.g. array['tomato', 'onion', 'toned milk']
--   p_qty    optional quantity per item, same order; default 1 each
-- =====================================================================
create or replace function compare_basket(
  p_items     text[],
  p_lat       double precision,
  p_lng       double precision,
  p_radius_km double precision default 5,
  p_qty       integer[] default null
)
returns table (
  store_id      bigint,
  store_name    text,
  distance_km   numeric,
  is_open       boolean,
  items_found   integer,
  items_missing text[],
  basket_total  numeric,
  matched_items jsonb  -- [{item, product_id, product_name, unit, qty, unit_price, line_total}]
)
language plpgsql
stable
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  v_here  geography := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
  v_count integer   := coalesce(array_length(p_items, 1), 0);
  v_qty   integer[] := coalesce(p_qty, array_fill(1, array[v_count]));
begin
  if v_count = 0 or v_count > 30 then
    raise exception 'basket must have between 1 and 30 items';
  end if;
  if coalesce(array_length(v_qty, 1), 0) <> v_count then
    raise exception 'p_qty must have one quantity for each item';
  end if;
  if exists (select 1 from unnest(v_qty) q where q is null or q <= 0) then
    raise exception 'every quantity must be at least 1';
  end if;
  if p_radius_km is null or p_radius_km <= 0 or p_radius_km > 50 then
    raise exception 'radius_km must be more than 0 and at most 50, got %', p_radius_km;
  end if;

  return query
  with wanted as (
    select w.pos, lower(trim(w.item)) as item, w.qty
    from unnest(p_items, v_qty) with ordinality as w(item, qty, pos)
  ),
  nearby as (
    select s.store_id, s.name, s.open_time, s.close_time,
           round((st_distance(s.location, v_here) / 1000)::numeric, 2) as dist_km
    from stores s
    where is_store_visible(s.status, s.suspended_until)
      and st_dwithin(s.location, v_here, p_radius_km * 1000)
  ),
  best as (
    -- for every store and basket item: the closest-named product with
    -- enough stock (cheapest one if two match equally well), or nulls
    select n.store_id, w.pos, w.item, w.qty,
           m.product_id, m.name_raw, m.unit, m.price
    from nearby n
    cross join wanted w
    left join lateral (
      select p.product_id, p.name_raw, p.unit, p.price
      from products p
      where p.store_id = n.store_id
        and p.quantity >= w.qty
        and (p.name_normalized % w.item or w.item <% p.name_normalized)
      order by similarity(p.name_normalized, w.item) desc, p.price
      limit 1
    ) m on true
  )
  select n.store_id,
         n.name,
         n.dist_km,
         is_open_now(n.open_time, n.close_time),
         count(b.product_id)::integer,
         coalesce(array_agg(b.item order by b.pos) filter (where b.product_id is null), '{}'),
         coalesce(sum(b.price * b.qty), 0),
         coalesce(jsonb_agg(jsonb_build_object(
                    'item',         b.item,
                    'product_id',   b.product_id,
                    'product_name', b.name_raw,
                    'unit',         b.unit,
                    'qty',          b.qty,
                    'unit_price',   b.price,
                    'line_total',   b.price * b.qty) order by b.pos)
                  filter (where b.product_id is not null), '[]'::jsonb)
  from nearby n
  join best b on b.store_id = n.store_id
  group by n.store_id, n.name, n.dist_km, n.open_time, n.close_time
  having count(b.product_id) > 0
  order by count(b.product_id) desc,  -- most items found first
           sum(b.price * b.qty),      -- then cheapest
           n.dist_km;                 -- then nearest
end;
$$;


-- =====================================================================
-- nearest_available_partner: the closest delivery partner to a store
-- who is available and not already on a delivery. No row if none is
-- free within the radius.
-- =====================================================================
create or replace function nearest_available_partner(
  p_store_id  bigint,
  p_radius_km double precision default 5
)
returns table (
  partner_id  uuid,
  full_name   text,
  phone       text,
  distance_km numeric
)
language sql
stable
set search_path = public, extensions
as $$
  select dp.partner_id,
         pr.full_name,
         pr.phone,
         round((st_distance(dp.location, s.location) / 1000)::numeric, 2)
  from stores s
  join delivery_partners dp
    on dp.is_available
   and st_dwithin(dp.location, s.location, p_radius_km * 1000)
  join profiles pr on pr.user_id = dp.partner_id
  where s.store_id = p_store_id
    and not exists (
      select 1 from deliveries d
      where d.partner_id = dp.partner_id
        and d.status in ('assigned', 'picked_up'))
  order by dp.location <-> s.location  -- nearest first (KNN distance operator)
  limit 1;
$$;


-- =====================================================================
-- place_order: places an order as ONE transaction.
-- Checks the store and stock, locks the product rows, then writes orders
-- and order_items, reduces stock and, for app delivery, assigns the
-- nearest free partner (assign_partner). If any step fails, the whole call is
-- rolled back, so stock and orders never disagree.
-- Returns the new order_id.
-- =====================================================================
create or replace function place_order(
  p_customer_id   uuid,
  p_store_id      bigint,
  p_delivery_mode text,
  p_product_ids   bigint[],
  p_qty           integer[]
)
returns bigint
language plpgsql
set search_path = public, extensions
as $$
declare
  v_store    stores%rowtype;
  v_count    integer := coalesce(array_length(p_product_ids, 1), 0);
  v_problems text;
  v_total    numeric;
  v_order_id bigint;
begin
  -- 1. check the input
  if v_count = 0 or v_count <> coalesce(array_length(p_qty, 1), 0) then
    raise exception 'need at least one product and one quantity for each product';
  end if;
  if exists (select 1 from unnest(p_qty) q where q is null or q <= 0) then
    raise exception 'every quantity must be at least 1';
  end if;
  if (select count(distinct x) from unnest(p_product_ids) x) <> v_count then
    raise exception 'product ids must be unique and not null';
  end if;

  -- 2. check the store
  select * into v_store from stores where store_id = p_store_id;
  if not found then
    raise exception 'store % does not exist', p_store_id;
  end if;
  if not is_store_visible(v_store.status, v_store.suspended_until) then
    raise exception 'store % is not taking orders', p_store_id;
  end if;
  if not is_open_now(v_store.open_time, v_store.close_time) then
    raise exception 'store % is closed now', p_store_id;
  end if;

  -- 3. lock the product rows so two orders can't sell the same stock.
  --    Locking in product_id order stops two orders deadlocking.
  perform 1
  from products p
  where p.product_id = any (p_product_ids)
  order by p.product_id
  for update;

  -- 4. every product must be in this store with enough stock
  select string_agg(
           coalesce(p.name_raw, 'product ' || w.product_id)
             || ' (wanted ' || w.qty || ', in stock ' || coalesce(p.quantity, 0) || ')',
           ', ')
  into v_problems
  from unnest(p_product_ids, p_qty) as w(product_id, qty)
  left join products p on p.product_id = w.product_id and p.store_id = p_store_id
  where p.product_id is null or p.quantity < w.qty;

  if v_problems is not null then
    raise exception 'not enough stock: %', v_problems;
  end if;

  -- 5. write the order, its items and the new stock
  select sum(p.price * w.qty) into v_total
  from unnest(p_product_ids, p_qty) as w(product_id, qty)
  join products p on p.product_id = w.product_id;

  insert into orders (customer_id, store_id, total_amount, delivery_mode, pickup_code)
  values (p_customer_id, p_store_id, v_total, p_delivery_mode,
          lpad(floor(random() * 10000)::int::text, 4, '0'))
  returning order_id into v_order_id;

  insert into order_items (order_id, product_id, qty, unit_price)
  select v_order_id, p.product_id, w.qty, p.price
  from unnest(p_product_ids, p_qty) as w(product_id, qty)
  join products p on p.product_id = w.product_id;

  update products p
  set quantity = p.quantity - w.qty
  from unnest(p_product_ids, p_qty) as w(product_id, qty)
  where p.product_id = w.product_id;

  -- 6. app delivery: give it to the nearest free partner, in the same transaction
  if p_delivery_mode = 'app_delivery' then
    perform assign_partner(v_order_id);
  end if;

  return v_order_id;
end;
$$;


-- =====================================================================
-- assign_partner: gives an app-delivery order to the nearest free
-- partner, creates its deliveries row and marks the partner busy.
-- Returns the partner's id, or null if nobody is free (the deliveries
-- row then stays 'unassigned' and the shop can call this again).
--
-- The partner search is written out here instead of calling
-- nearest_available_partner because it must lock the partner row
-- (FOR UPDATE SKIP LOCKED): two orders placed at the same moment can
-- then never get the same partner.
-- =====================================================================
create or replace function assign_partner(
  p_order_id  bigint,
  p_radius_km double precision default 5
)
returns uuid
language plpgsql
set search_path = public, extensions
as $$
declare
  v_order   orders%rowtype;
  v_partner uuid;
begin
  select * into v_order from orders where order_id = p_order_id for update;
  if not found then
    raise exception 'order % does not exist', p_order_id;
  end if;
  if v_order.delivery_mode <> 'app_delivery' then
    raise exception 'order % is not an app delivery order', p_order_id;
  end if;
  if v_order.status in ('delivered', 'cancelled') then
    raise exception 'order % is already %', p_order_id, v_order.status;
  end if;

  insert into deliveries (order_id) values (p_order_id)
  on conflict (order_id) do nothing;

  -- already has a partner: nothing to do
  select d.partner_id into v_partner from deliveries d where d.order_id = p_order_id;
  if v_partner is not null then
    return v_partner;
  end if;

  select dp.partner_id into v_partner
  from delivery_partners dp
  join stores s on s.store_id = v_order.store_id
  where dp.is_available
    and st_dwithin(dp.location, s.location, p_radius_km * 1000)
    and not exists (
      select 1 from deliveries d
      where d.partner_id = dp.partner_id
        and d.status in ('assigned', 'picked_up'))
  order by dp.location <-> s.location
  limit 1
  for update of dp skip locked;

  if v_partner is null then
    return null;
  end if;

  update deliveries
  set partner_id = v_partner, status = 'assigned', assigned_at = now()
  where order_id = p_order_id;

  update delivery_partners set is_available = false where partner_id = v_partner;

  insert into notifications (user_id, type, message)
  values (v_partner, 'delivery', format('New delivery job: order #%s. Collect it from the shop.', p_order_id));
  return v_partner;
end;
$$;


-- =====================================================================
-- set_order_status: changes an order's status as ONE transaction and
-- keeps the related rows in step:
--   cancelled  -> stock goes back to the shelf; an app delivery is
--                 cancelled and its partner freed
--   picked_up  -> (app delivery) the delivery records the pickup time
--   delivered  -> (app delivery) the delivery is closed and the partner
--                 is free again
-- p_from is the status the caller saw. If the order changed since then,
-- nothing is written, so two people can't both move the same order.
-- Which changes are allowed, and by whom, is checked in the backend
-- (app/services/orders.py) before this is called.
-- =====================================================================
create or replace function set_order_status(
  p_order_id bigint,
  p_from     text,
  p_to       text
)
returns void
language plpgsql
set search_path = public, extensions
as $$
declare
  v_mode    text;
  v_partner uuid;
begin
  update orders set status = p_to
  where order_id = p_order_id and status = p_from
  returning delivery_mode into v_mode;

  if not found then
    raise exception 'order % is no longer %, reload and try again', p_order_id, p_from;
  end if;

  if p_to = 'cancelled' then
    update products p
    set quantity = p.quantity + oi.qty
    from order_items oi
    where oi.order_id = p_order_id and p.product_id = oi.product_id;
  end if;

  if v_mode <> 'app_delivery' then
    return;
  end if;

  select d.partner_id into v_partner from deliveries d where d.order_id = p_order_id;

  if p_to = 'picked_up' then
    update deliveries set status = 'picked_up', picked_up_at = now()
    where order_id = p_order_id;
  elsif p_to = 'delivered' then
    update deliveries set status = 'delivered', delivered_at = now()
    where order_id = p_order_id;
    update delivery_partners set is_available = true where partner_id = v_partner;
  elsif p_to = 'cancelled' then
    update deliveries set status = 'cancelled' where order_id = p_order_id;
    if v_partner is not null then
      update delivery_partners set is_available = true where partner_id = v_partner;
    end if;
  end if;
end;
$$;


-- =====================================================================
-- Order notifications (trigger): the shop owner hears about new orders,
-- the customer hears about every status change.
-- =====================================================================
create or replace function notify_order_change()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_store stores%rowtype;
begin
  select * into v_store from stores where store_id = new.store_id;

  if tg_op = 'INSERT' then
    if v_store.owner_id is not null then
      insert into notifications (user_id, type, message)
      values (v_store.owner_id, 'order',
              format('New %s order #%s for Rs %s.',
                     replace(new.delivery_mode, '_', ' '), new.order_id, new.total_amount));
    end if;
  elsif new.status is distinct from old.status then
    insert into notifications (user_id, type, message)
    values (new.customer_id, 'order',
            format('Your order #%s from %s is now %s.',
                   new.order_id, v_store.name, replace(new.status, '_', ' ')));
  end if;
  return null;  -- AFTER trigger: the return value is ignored
end;
$$;

create or replace trigger orders_notify
  after insert or update of status on orders
  for each row execute function notify_order_change();


-- =====================================================================
-- resolve_complaint: an admin approves or dismisses a pending complaint,
-- and the customer is told. One transaction. A complaint is decided once.
-- =====================================================================
create or replace function resolve_complaint(
  p_complaint_id bigint,
  p_admin_id     uuid,
  p_status       text
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_customer uuid;
  v_store    text;
begin
  if p_status is null or p_status not in ('approved', 'dismissed') then
    raise exception 'status must be approved or dismissed, got %', p_status;
  end if;

  update complaints c
  set status = p_status, resolved_by = p_admin_id, resolved_at = now()
  where c.complaint_id = p_complaint_id and c.status = 'pending'
  returning c.customer_id, (select s.name from stores s where s.store_id = c.store_id)
  into v_customer, v_store;

  if not found then
    raise exception 'complaint % is not pending (already decided, or does not exist)', p_complaint_id;
  end if;

  insert into notifications (user_id, type, message)
  values (v_customer, 'complaint',
          case p_status
            when 'approved' then format('Your wrong-price report about %s was upheld. Thank you for reporting it.', v_store)
            else format('Your wrong-price report about %s was reviewed and dismissed.', v_store)
          end);
end;
$$;


-- =====================================================================
-- reinstate_store: an admin makes a warned, suspended or blocked store
-- active again and the owner is told. One transaction.
-- =====================================================================
create or replace function reinstate_store(p_store_id bigint)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_store stores%rowtype;
begin
  select * into v_store from stores where store_id = p_store_id for update;
  if not found then
    raise exception 'store % does not exist', p_store_id;
  end if;
  if v_store.status = 'active' then
    raise exception 'store % is already active', p_store_id;
  end if;

  update stores set status = 'active', suspended_until = null where store_id = p_store_id;

  if v_store.owner_id is not null then
    insert into notifications (user_id, type, message)
    values (v_store.owner_id, 'penalty',
            format('%s is active on Kadai again and shows in search.', v_store.name));
  end if;
end;
$$;


-- =====================================================================
-- apply_penalty: one transaction that
--   1. records the penalty,
--   2. changes the store's status (warned / suspended / blocked),
--   3. takes a fine out of wallet_balance (it may go below 0),
--   4. notifies the shop owner.
-- A penalty never makes a store's status milder: a warning to a
-- blocked store leaves it blocked. A suspension that has already ended
-- counts as 'warned'. Returns the new penalty_id.
-- The suggested tier is worked out in the backend
-- (app/services/penalties.py); the admin may override it.
-- =====================================================================
create or replace function apply_penalty(
  p_store_id     bigint,
  p_complaint_id bigint,
  p_type         text,
  p_admin_id     uuid,
  p_fine_amount  numeric default null,
  p_suspend_days integer default 7
)
returns bigint
language plpgsql
set search_path = public
as $$
declare
  v_store      stores%rowtype;
  v_status     text;
  v_until      timestamptz;
  v_fine       numeric := case when p_type = 'fine' then p_fine_amount end;
  v_penalty_id bigint;
  v_message    text;
begin
  if p_type is null or p_type not in ('warning', 'fine', 'suspend', 'block') then
    raise exception 'penalty type must be warning, fine, suspend or block, got %', p_type;
  end if;
  if p_type = 'suspend' and (p_suspend_days is null or p_suspend_days not between 1 and 90) then
    raise exception 'suspension must be 1 to 90 days, got %', p_suspend_days;
  end if;

  -- lock the store so two admins can't penalise it at the same moment
  select * into v_store from stores where store_id = p_store_id for update;
  if not found then
    raise exception 'store % does not exist', p_store_id;
  end if;

  if p_complaint_id is not null and not exists (
       select 1 from complaints
       where complaint_id = p_complaint_id and store_id = p_store_id and status = 'approved') then
    raise exception 'complaint % is not an approved complaint about store %', p_complaint_id, p_store_id;
  end if;

  -- the CHECK on penalties rejects a fine without an amount
  insert into penalties (store_id, complaint_id, type, fine_amount, applied_by)
  values (p_store_id, p_complaint_id, p_type, v_fine, p_admin_id)
  returning penalty_id into v_penalty_id;

  -- current status, treating an ended suspension as 'warned'
  v_status := v_store.status;
  v_until  := v_store.suspended_until;
  if v_status = 'suspended' and v_until <= now() then
    v_status := 'warned';
    v_until  := null;
  end if;

  if p_type = 'block' then
    v_status := 'blocked';
    v_until  := null;
  elsif p_type = 'suspend' then
    if v_status <> 'blocked' then
      v_status := 'suspended';
      v_until  := greatest(coalesce(v_until, now()), now() + make_interval(days => p_suspend_days));
    end if;
  elsif v_status = 'active' then  -- warning or fine
    v_status := 'warned';
  end if;

  update stores
  set status          = v_status,
      suspended_until = v_until,
      wallet_balance  = wallet_balance - coalesce(v_fine, 0)
  where store_id = p_store_id;

  if v_store.owner_id is not null then
    v_message := case p_type
      when 'warning' then format('Warning for %s: a wrong-price complaint was upheld. '
                                 'More complaints lead to fines and suspension.', v_store.name)
      when 'fine'    then format('Rs %s was taken from the %s wallet for a wrong-price complaint. '
                                 'New balance: Rs %s.', v_fine, v_store.name, v_store.wallet_balance - v_fine)
      when 'suspend' then format('%s is suspended until %s and hidden from search.', v_store.name,
                                 to_char(v_until at time zone 'Asia/Kolkata', 'DD Mon YYYY HH12:MI AM'))
      else                format('%s has been blocked on Kadai.', v_store.name)
    end;
    if p_type = 'suspend' and v_status = 'blocked' then
      v_message := format('%s is already blocked; the suspension was recorded.', v_store.name);
    end if;
    insert into notifications (user_id, type, message)
    values (v_store.owner_id, 'penalty', v_message);
  end if;

  return v_penalty_id;
end;
$$;


-- =====================================================================
-- platform_insights: everything the public Insights dashboard shows, in
-- one call, so all the maths stays in SQL.
--   totals      platform-wide counts
--   stores      one entry per visible store: position relative to
--               (p_lat, p_lng) in km, stock, and how many items it sells
--               at the lowest price
--   price_gaps  the items whose price differs most between shops
-- Only public facts are returned: no wallets, owners, customers or
-- per-store order counts.
-- =====================================================================
create or replace function platform_insights(
  p_lat double precision default 12.8406,   -- VIT Chennai
  p_lng double precision default 80.1534
)
returns jsonb
language sql
stable
set search_path = public, extensions
as $$
  with centre as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as here
  ),
  shops as (
    select s.store_id, s.name, s.address, s.location,
           st_y(s.location::geometry) as lat,
           st_x(s.location::geometry) as lng,
           is_open_now(s.open_time, s.close_time) as is_open
    from stores s
    where is_store_visible(s.status, s.suspended_until)
  ),
  -- every in-stock listing, next to the lowest and highest price of the
  -- same item and pack size across all shops (window functions)
  listings as (
    select p.store_id, p.name_normalized, p.unit, p.price, p.quantity,
           min(p.price) over same_item as lowest,
           max(p.price) over same_item as highest,
           count(*)     over same_item as shop_count
    from products p
    join shops using (store_id)
    where p.quantity > 0
    window same_item as (partition by p.name_normalized, p.unit)
  ),
  per_store as (
    select store_id,
           count(*)                                                  as products,
           sum(quantity)                                             as stock_units,
           count(*) filter (where shop_count > 1 and price = lowest) as best_prices
    from listings
    group by store_id
  ),
  compared as (
    select name_normalized, unit, shop_count, lowest, highest,
           round((highest - lowest) / lowest * 100, 1) as gap_percent
    from listings
    where shop_count > 1
    group by name_normalized, unit, shop_count, lowest, highest
  )
  select jsonb_build_object(
    'totals', jsonb_build_object(
      'stores',           (select count(*) from shops),
      'open_now',         (select count(*) from shops where is_open),
      'products',         (select count(*) from listings),
      'stock_units',      (select coalesce(sum(quantity), 0) from listings),
      'compared_items',   (select count(*) from compared),
      'average_gap',      (select coalesce(round(avg(gap_percent), 1), 0) from compared),
      'orders',           (select count(*) from orders where status <> 'cancelled'),
      'price_changes',    (select count(*) from price_history),
      'partners_on_duty', (select count(*) from delivery_partners where is_available)
    ),
    'stores', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'store_id',    s.store_id,
               'name',        s.name,
               'address',     s.address,
               'is_open',     s.is_open,
               'distance_km', round((st_distance(s.location, c.here) / 1000)::numeric, 2),
               -- offsets for drawing a to-scale map: east and north are positive
               'east_km',  round((sign(s.lng - p_lng) * st_distance(
                             c.here, st_setsrid(st_makepoint(s.lng, p_lat), 4326)::geography) / 1000)::numeric, 3),
               'north_km', round((sign(s.lat - p_lat) * st_distance(
                             c.here, st_setsrid(st_makepoint(p_lng, s.lat), 4326)::geography) / 1000)::numeric, 3),
               'products',    coalesce(ps.products, 0),
               'stock_units', coalesce(ps.stock_units, 0),
               'best_prices', coalesce(ps.best_prices, 0)) order by s.store_id), '[]'::jsonb)
      from shops s
      cross join centre c
      left join per_store ps using (store_id)
    ),
    'price_gaps', (
      select coalesce(jsonb_agg(to_jsonb(g) order by g.gap_percent desc, g.name), '[]'::jsonb)
      from (
        select name_normalized as name, unit, shop_count, lowest, highest, gap_percent
        from compared
        where highest > lowest
        order by gap_percent desc, name_normalized
        limit 8
      ) g
    )
  );
$$;
