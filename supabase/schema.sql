-- =====================================================================
-- Kadai: schema.sql
-- Tables, constraints, indexes, the complaint stats view and row-level
-- security. Run this first, on an empty database, in the Supabase SQL
-- editor. Then run functions.sql, then seed.sql.
-- =====================================================================

-- PostGIS: the geography type and distance functions.
-- pg_trgm: trigram similarity, used for typo-tolerant product search.
create extension if not exists postgis with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Find PostGIS and pg_trgm types and operators without a schema prefix.
set search_path = public, extensions;


-- ---------------------------------------------------------------------
-- profiles: one row per login account.
-- Supabase Auth owns auth.users (email, password). This table holds the
-- app's own fields, including the role that decides what a user can do.
-- ---------------------------------------------------------------------
create table profiles (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) > 0),
  phone     text unique check (phone ~ '^[0-9]{10}$'),  -- optional, 10-digit mobile
  role      text not null default 'customer'
            check (role in ('customer', 'shopkeeper', 'admin', 'delivery'))
);
comment on table profiles is 'App data for each Supabase Auth user, including their role.';


-- ---------------------------------------------------------------------
-- stores: a shop that lists its products on Kadai.
-- ---------------------------------------------------------------------
create table stores (
  store_id        bigint generated always as identity primary key,
  owner_id        uuid references profiles (user_id) on delete set null,  -- null for seed shops
  name            text not null check (length(trim(name)) > 0),
  phone           text not null check (phone ~ '^[0-9]{10}$'),
  address         text not null check (length(trim(address)) > 0),
  location        geography(Point, 4326) not null,     -- POINT(lng lat)
  open_time       time not null,
  close_time      time not null,                       -- may be after midnight, e.g. 07:00 to 01:00
  status          text not null default 'active'
                  check (status in ('active', 'warned', 'suspended', 'blocked')),
  suspended_until timestamptz,
  wallet_balance  numeric(10, 2) not null default 0,   -- fines come out of this; can go below 0
  created_at      timestamptz not null default now(),

  -- the same open and close time would be ambiguous: never open, or always open?
  constraint stores_hours_check check (open_time <> close_time),
  -- an end date exists exactly when the store is suspended
  constraint stores_suspension_check
    check ((status = 'suspended') = (suspended_until is not null)),
  -- the same shop can't be listed twice at one address
  constraint stores_name_address_key unique (name, address)
);
comment on table stores is 'Shops on Kadai. Suspended and blocked shops are hidden from search.';

create index stores_location_idx on stores using gist (location);
create index stores_owner_idx on stores (owner_id);


-- ---------------------------------------------------------------------
-- products: what each shop sells, with current price and stock.
-- ---------------------------------------------------------------------
create table products (
  product_id      bigint generated always as identity primary key,
  store_id        bigint not null references stores (store_id) on delete cascade,
  name_raw        text not null check (length(trim(name_raw)) > 0),  -- as the shopkeeper typed it
  name_normalized text not null                                      -- clean lowercase English name, used for search
                  check (name_normalized <> '' and name_normalized = lower(trim(name_normalized))),
  unit            text not null                                      -- pack size, e.g. '1 kg', '500 ml', '1 pc'
                  check (unit ~ '^[0-9]+(\.[0-9]+)? (kg|g|l|ml|pc|pack|strip|dozen|m)$'),
  price           numeric(10, 2) not null check (price > 0),        -- price of one unit
  quantity        integer not null default 0 check (quantity >= 0), -- units in stock
  updated_at      timestamptz not null default now(),               -- kept current by a trigger

  -- a shop lists each product, in each pack size, only once
  constraint products_store_name_unit_key unique (store_id, name_normalized, unit),
  -- target for the complaints foreign key that checks a product belongs to its store
  constraint products_id_store_key unique (product_id, store_id)
);
comment on table products is 'Products listed by each shop, with current price and stock.';

-- Trigram index: lets search find "tomato" when someone types "tomoto".
create index products_name_trgm_idx on products using gin (name_normalized gin_trgm_ops);


-- ---------------------------------------------------------------------
-- price_history: every price change, written by a trigger on products.
-- ---------------------------------------------------------------------
create table price_history (
  id         bigint generated always as identity primary key,
  product_id bigint not null references products (product_id) on delete cascade,
  old_price  numeric(10, 2) not null check (old_price > 0),
  new_price  numeric(10, 2) not null check (new_price > 0),
  changed_at timestamptz not null default now(),

  constraint price_history_changed_check check (old_price <> new_price)
);
comment on table price_history is 'Log of product price changes. Filled only by the log_price_change trigger.';

create index price_history_product_idx on price_history (product_id, changed_at desc);


-- ---------------------------------------------------------------------
-- orders: one order from one customer at one shop.
-- ---------------------------------------------------------------------
create table orders (
  order_id      bigint generated always as identity primary key,
  customer_id   uuid not null references profiles (user_id) on delete restrict,
  store_id      bigint not null references stores (store_id) on delete restrict,
  total_amount  numeric(10, 2) not null check (total_amount > 0),  -- set by place_order from order_items
  delivery_mode text not null
                check (delivery_mode in ('pickup', 'store_delivery', 'app_delivery')),
  status        text not null default 'placed'
                check (status in ('placed', 'confirmed', 'packed', 'picked_up',
                                  'out_for_delivery', 'delivered', 'cancelled')),
  pickup_code   text not null check (pickup_code ~ '^[0-9]{4}$'),  -- customer shows this at handover
  created_at    timestamptz not null default now(),

  -- Each delivery mode uses only some statuses:
  --   pickup:         placed -> confirmed -> packed -> picked_up (customer collected it)
  --   store_delivery: placed -> confirmed -> packed -> out_for_delivery -> delivered
  --   app_delivery:   placed -> confirmed -> packed -> picked_up (by partner)
  --                   -> out_for_delivery -> delivered
  -- Any order can be cancelled.
  constraint orders_mode_status_check check (
       (delivery_mode = 'pickup'         and status not in ('out_for_delivery', 'delivered'))
    or (delivery_mode = 'store_delivery' and status <> 'picked_up')
    or  delivery_mode = 'app_delivery'
  )
);
comment on table orders is 'Customer orders. Created only through place_order so stock stays correct.';

create index orders_customer_idx on orders (customer_id, created_at desc);
create index orders_store_idx on orders (store_id, created_at desc);


-- ---------------------------------------------------------------------
-- order_items: the products in an order. One row per product.
-- ---------------------------------------------------------------------
create table order_items (
  order_id   bigint not null references orders (order_id) on delete cascade,
  product_id bigint not null references products (product_id) on delete restrict,
  qty        integer not null check (qty > 0),
  unit_price numeric(10, 2) not null check (unit_price > 0),  -- price when ordered; later changes don't affect it

  primary key (order_id, product_id)
);
comment on table order_items is 'Line items of each order, with the price at the time of ordering.';

create index order_items_product_idx on order_items (product_id);


-- ---------------------------------------------------------------------
-- complaints: a customer reports that a shop charged a different price
-- from the one Kadai showed.
-- ---------------------------------------------------------------------
create table complaints (
  complaint_id      bigint generated always as identity primary key,
  customer_id       uuid not null references profiles (user_id) on delete restrict,
  -- store_id is stored, not looked up through product_id, because the
  -- product can be deleted later and the complaint must still count
  -- against the store.
  store_id          bigint not null references stores (store_id) on delete cascade,
  product_id        bigint,                                            -- null if the product was deleted
  claimed_price     numeric(10, 2) not null check (claimed_price > 0),     -- what the shop charged
  app_price_at_time numeric(10, 2) not null check (app_price_at_time > 0), -- what Kadai showed
  photo_url         text,                                              -- bill or price tag photo
  ai_note           text,                                              -- short summary written by the LLM
  status            text not null default 'pending'
                    check (status in ('pending', 'approved', 'dismissed')),
  resolved_by       uuid references profiles (user_id) on delete set null,  -- admin who decided
  resolved_at       timestamptz,
  created_at        timestamptz not null default now(),

  constraint complaints_price_differs_check check (claimed_price <> app_price_at_time),
  -- a decision time exists exactly when the complaint is no longer pending
  constraint complaints_resolved_check check ((status = 'pending') = (resolved_at is null)),
  -- target for the penalties foreign key that checks a complaint belongs to its store
  constraint complaints_id_store_key unique (complaint_id, store_id),
  -- the product must belong to this same store; if the product is
  -- deleted, only product_id is cleared and store_id is kept
  constraint complaints_product_fk foreign key (product_id, store_id)
    references products (product_id, store_id) on delete set null (product_id)
);
comment on table complaints is 'Wrong-price reports from customers, reviewed by admins.';

create index complaints_store_status_idx on complaints (store_id, status, created_at);
create index complaints_customer_idx on complaints (customer_id);


-- ---------------------------------------------------------------------
-- penalties: action an admin took against a store.
-- ---------------------------------------------------------------------
create table penalties (
  penalty_id   bigint generated always as identity primary key,
  store_id     bigint not null references stores (store_id) on delete cascade,
  complaint_id bigint,                                  -- null if the admin acted without a complaint
  type         text not null check (type in ('warning', 'fine', 'suspend', 'block')),
  fine_amount  numeric(10, 2) check (fine_amount > 0),
  applied_by   uuid not null references profiles (user_id) on delete restrict,  -- the admin
  applied_at   timestamptz not null default now(),

  -- only fines have an amount, and every fine has one
  constraint penalties_fine_check check ((type = 'fine') = (fine_amount is not null)),
  -- one penalty per complaint at most
  constraint penalties_complaint_key unique (complaint_id),
  -- the complaint must be about this same store
  constraint penalties_complaint_fk foreign key (complaint_id, store_id)
    references complaints (complaint_id, store_id) on delete set null (complaint_id)
);
comment on table penalties is 'Warnings, fines, suspensions and blocks applied to stores.';

create index penalties_store_idx on penalties (store_id, applied_at desc);


-- ---------------------------------------------------------------------
-- delivery_partners: extra data for users with role 'delivery'.
-- ---------------------------------------------------------------------
create table delivery_partners (
  partner_id   uuid primary key references profiles (user_id) on delete cascade,
  location     geography(Point, 4326),               -- last known position, POINT(lng lat)
  is_available boolean not null default false,

  -- can't take jobs without a known location
  constraint delivery_partners_location_check check (not is_available or location is not null)
);
comment on table delivery_partners is 'App delivery partners, their position and availability.';

create index delivery_partners_location_idx on delivery_partners using gist (location);


-- ---------------------------------------------------------------------
-- deliveries: an app-delivery order and the partner carrying it.
-- ---------------------------------------------------------------------
create table deliveries (
  delivery_id  bigint generated always as identity primary key,
  order_id     bigint not null unique references orders (order_id) on delete cascade,
  partner_id   uuid references delivery_partners (partner_id) on delete restrict,
  assigned_at  timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  status       text not null default 'unassigned'
               check (status in ('unassigned', 'assigned', 'picked_up', 'delivered', 'cancelled')),

  -- unassigned has no partner; assigned, picked_up and delivered have one;
  -- cancelled may or may not
  constraint deliveries_partner_check check (
       (status = 'unassigned' and partner_id is null)
    or (status in ('assigned', 'picked_up', 'delivered') and partner_id is not null)
    or  status = 'cancelled'
  ),
  -- times move forward: assigned -> picked up -> delivered
  constraint deliveries_assigned_at_check check (partner_id is null or assigned_at is not null),
  constraint deliveries_picked_up_at_check check (
    picked_up_at is null or (assigned_at is not null and picked_up_at >= assigned_at)),
  constraint deliveries_delivered_at_check check (
    delivered_at is null or (picked_up_at is not null and delivered_at >= picked_up_at)),
  -- each status has its time filled in
  constraint deliveries_status_time_check check (
        (status not in ('picked_up', 'delivered') or picked_up_at is not null)
    and (status <> 'delivered' or delivered_at is not null)
  )
);
comment on table deliveries is 'Delivery jobs for app_delivery orders.';

-- A partner carries at most one active delivery at a time (partial unique index).
create unique index deliveries_one_active_per_partner
  on deliveries (partner_id) where status in ('assigned', 'picked_up');
create index deliveries_partner_idx on deliveries (partner_id);


-- ---------------------------------------------------------------------
-- notifications: messages shown in a user's notification list.
-- ---------------------------------------------------------------------
create table notifications (
  notif_id   bigint generated always as identity primary key,
  user_id    uuid not null references profiles (user_id) on delete cascade,
  type       text not null check (type in ('order', 'delivery', 'complaint', 'penalty', 'system')),
  message    text not null check (length(trim(message)) > 0),
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);
comment on table notifications is 'In-app notifications for every kind of user.';

create index notifications_user_idx on notifications (user_id, is_read, created_at desc);


-- ---------------------------------------------------------------------
-- store_complaint_stats: approved complaints per store in the last 90
-- days. The admin's suggested penalty tier is based on this count.
-- ---------------------------------------------------------------------
create view store_complaint_stats
with (security_invoker = true) as
select s.store_id,
       s.name                as store_name,  -- allowed without GROUP BY: depends on the PK store_id
       s.status,
       count(c.complaint_id) as approved_last_90_days,
       max(c.created_at)     as latest_complaint_at
from stores s
left join complaints c
       on c.store_id = s.store_id
      and c.status = 'approved'
      and c.created_at >= now() - interval '90 days'
group by s.store_id;

comment on view store_complaint_stats is 'Approved complaints per store in the last 90 days (0 if none).';


-- ---------------------------------------------------------------------
-- Row-level security: on for every table, with no policies.
-- The frontend's anon key then can't read or write any table directly.
-- The backend uses the service role key, which bypasses RLS.
-- ---------------------------------------------------------------------
alter table profiles          enable row level security;
alter table stores            enable row level security;
alter table products          enable row level security;
alter table price_history     enable row level security;
alter table orders            enable row level security;
alter table order_items       enable row level security;
alter table complaints        enable row level security;
alter table penalties         enable row level security;
alter table delivery_partners enable row level security;
alter table deliveries        enable row level security;
alter table notifications     enable row level security;
