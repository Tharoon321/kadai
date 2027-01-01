-- =====================================================================
-- Kadai: online.sql
-- Online delivery apps next to local shops: their fees, products and
-- prices, and compare_basket, which compares a shopping list across both.
-- Run after functions.sql. Safe to run again.
-- =====================================================================

set search_path = public, extensions;


-- ---------------------------------------------------------------------
-- online_platforms: a delivery app and what it charges on top of prices.
-- ---------------------------------------------------------------------
create table if not exists online_platforms (
  platform_id         bigint generated always as identity primary key,
  name                text not null unique check (length(trim(name)) > 0),
  search_url          text not null                      -- {q} is replaced by the product name
                      check (search_url like 'https://%{q}%'),
  delivery_fee        numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  free_delivery_above numeric(10, 2) check (free_delivery_above > 0),  -- null: delivery is never free
  handling_fee        numeric(10, 2) not null default 0 check (handling_fee >= 0),
  min_order           numeric(10, 2) not null default 0 check (min_order >= 0),
  eta_minutes         integer not null check (eta_minutes > 0),
  is_active           boolean not null default true      -- false hides it from comparisons
);
comment on table online_platforms is 'Online delivery apps and their fees.';


-- ---------------------------------------------------------------------
-- online_products: what each app sells. Names and units follow the same
-- rules as products, so both can be compared.
-- ---------------------------------------------------------------------
create table if not exists online_products (
  online_product_id bigint generated always as identity primary key,
  platform_id       bigint not null references online_platforms (platform_id) on delete cascade,
  name_raw          text not null check (length(trim(name_raw)) > 0),
  name_normalized   text not null
                    check (name_normalized <> '' and name_normalized = lower(trim(name_normalized))),
  unit              text not null
                    check (unit ~ '^[0-9]+(\.[0-9]+)? (kg|g|l|ml|pc|pack|strip|dozen|m)$'),

  constraint online_products_name_unit_key unique (platform_id, name_normalized, unit)
);
comment on table online_products is 'Products sold by each online app, one row per pack size.';

create index if not exists online_products_name_trgm_idx
  on online_products using gin (name_normalized gin_trgm_ops);


-- ---------------------------------------------------------------------
-- online_prices: every price seen for an online product. Rows are only
-- added, never changed, so old prices stay as history.
-- ---------------------------------------------------------------------
create table if not exists online_prices (
  price_id          bigint generated always as identity primary key,
  online_product_id bigint not null references online_products (online_product_id) on delete cascade,
  price             numeric(10, 2) not null check (price > 0),
  source            text not null check (source in ('sample', 'customer')),
  reported_by       uuid references profiles (user_id) on delete cascade,
  created_at        timestamptz not null default now(),

  -- a customer price has a customer; a sample price doesn't
  constraint online_prices_reporter_check check ((source = 'customer') = (reported_by is not null))
);
comment on table online_prices is 'Prices of online products: sample data, or added by a customer.';

create index if not exists online_prices_product_idx on online_prices (online_product_id, created_at desc);
create index if not exists online_prices_reporter_idx on online_prices (reported_by);


-- ---------------------------------------------------------------------
-- online_current_prices: the price to use for each online product.
-- The newest customer price wins for 7 days; after that the sample price
-- is used again, or nothing if there is none.
-- ---------------------------------------------------------------------
create or replace view online_current_prices
with (security_invoker = true) as
select distinct on (online_product_id)
       online_product_id, price, source, created_at
from online_prices
where source = 'sample' or created_at > now() - interval '7 days'
order by online_product_id, (source = 'customer') desc, created_at desc, price_id desc;

comment on view online_current_prices is 'Price in use for each online product. Customer prices expire after 7 days.';


-- The anon key can't read or write these tables; only the backend can.
alter table online_platforms enable row level security;
alter table online_products  enable row level security;
alter table online_prices    enable row level security;


-- =====================================================================
-- Pack sizes. '500 g' and '1 kg' are the same kind, so they can be
-- compared; '1 kg' and '1 pack' can't.
-- =====================================================================
create or replace function pack_kind(p_unit text)
returns text
language sql
immutable
as $$
  select case split_part(p_unit, ' ', 2)
           when 'kg'    then 'g'
           when 'l'     then 'ml'
           when 'dozen' then 'pc'
           else split_part(p_unit, ' ', 2)
         end;
$$;

-- The amount in the small unit: '1.5 kg' -> 1500, '1 dozen' -> 12.
create or replace function pack_amount(p_unit text)
returns numeric
language sql
immutable
as $$
  select split_part(p_unit, ' ', 1)::numeric
         * case split_part(p_unit, ' ', 2) when 'kg' then 1000 when 'l' then 1000 when 'dozen' then 12 else 1 end;
$$;


-- =====================================================================
-- Name checks for the basket. Trigram search alone is too loose when the
-- app picks a product for the customer: 'milk powder' looks like
-- 'tea powder', and 'tomato ketchup' looks like 'tomato'.
-- =====================================================================

-- The words that say what a product is, without packaging words.
create or replace function name_words(p_text text)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(w order by pos), '{}')
  from regexp_split_to_table(lower(p_text), '[\s(),./&-]+') with ordinality as t(w, pos)
  where w <> '' and w <> all (array['fresh', 'pack', 'packet', 'packets', 'strip', 'tablet', 'tablets', 'bottle',
                                    'and', 'of', 'for', 'with']);
$$;

-- Is this word in the list, allowing typos? Short words must be equal (or plural): 'aaa' is not 'aa'.
create or replace function has_word(p_words text[], p_word text)
returns boolean
language sql
immutable
set search_path = public, extensions
as $$
  select exists (
    select 1 from unnest(p_words) as x
    where x = p_word or x = p_word || 's' or p_word = x || 's'
       or (length(p_word) > 3 and word_similarity(p_word, x) >= 0.4)
  );
$$;

-- Can this product be what the customer asked for?
--  1. The last word says what it is: 'tomato ketchup' needs a ketchup.
--  2. One name may say more than the other ('brown eggs' and 'eggs'), but they
--     must not disagree ('milk powder' and 'tea powder').
create or replace function is_same_product(p_wanted text, p_name text, p_label text)
returns boolean
language sql
immutable
set search_path = public, extensions
as $$
  with w as (select name_words(p_wanted) as wanted, name_words(p_name) as own,
                    name_words(p_name || ' ' || p_label) as every)
  select cardinality(wanted) < 2
      or (has_word(every, wanted[cardinality(wanted)])
          and (not exists (select 1 from unnest(wanted) x where not has_word(every, x))
               or not exists (select 1 from unnest(own) x where not has_word(wanted, x))))
  from w;
$$;


-- =====================================================================
-- compare_basket: what every nearby shop and online app has from a
-- shopping list, at what price.
-- p_items: cleaned item names, e.g. array['tomato', 'eggs'].
-- p_qty:   how many of each. Leave it out for one of each.
-- p_units: pack size wanted for each item, e.g. '1 kg'. Null means any:
--          the size most nearby shops sell is used, the same for everybody.
-- A seller with smaller packs needs more of them: 1 kg is 2 x 500 g.
-- Fees are returned, not added; the backend works out the best plan.
-- =====================================================================
drop function if exists compare_basket(text[], double precision, double precision, double precision, integer[]);

create or replace function compare_basket(
  p_items     text[],
  p_lat       double precision,
  p_lng       double precision,
  p_radius_km double precision default 5,
  p_qty       integer[] default null,
  p_units     text[] default null
)
returns table (
  seller_type         text,           -- shop | online
  seller_id           bigint,         -- store_id or platform_id
  seller_name         text,
  distance_km         numeric,        -- null for online
  eta_minutes         integer,        -- null for shops
  is_open             boolean,
  search_url          text,           -- null for shops
  delivery_fee        numeric,
  free_delivery_above numeric,
  handling_fee        numeric,
  min_order           numeric,
  items_found         integer,
  items_missing       text[],
  basket_total        numeric,        -- products only, without fees
  matched_items       jsonb           -- [{pos, item, wanted_unit, product_id, product_name, name, unit, qty,
                                      --   unit_price, line_total, source, priced_at}]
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
  v_units text[]    := coalesce(p_units, array_fill(null::text, array[v_count]));
begin
  if v_count = 0 or v_count > 30 then
    raise exception 'basket must have between 1 and 30 items';
  end if;
  if coalesce(array_length(v_qty, 1), 0) <> v_count then
    raise exception 'p_qty must have one quantity for each item';
  end if;
  if coalesce(array_length(v_units, 1), 0) <> v_count then
    raise exception 'p_units must have one pack size for each item';
  end if;
  if exists (select 1 from unnest(v_qty) q where q is null or q <= 0) then
    raise exception 'every quantity must be at least 1';
  end if;
  if p_radius_km is null or p_radius_km <= 0 or p_radius_km > 50 then
    raise exception 'radius_km must be more than 0 and at most 50, got %', p_radius_km;
  end if;

  return query
  with wanted as (
    select w.pos, lower(trim(w.item)) as item, w.qty, w.unit
    from unnest(p_items, v_qty, v_units) with ordinality as w(item, qty, unit, pos)
  ),
  sellers as (
    select 'shop' as kind, s.store_id as id, s.name,
           round((st_distance(s.location, v_here) / 1000)::numeric, 2) as dist_km,
           null::integer as eta, is_open_now(s.open_time, s.close_time) as open_now, null::text as url,
           0::numeric as fee, null::numeric as free_above, 0::numeric as handling, 0::numeric as minimum
    from stores s
    where is_store_visible(s.status, s.suspended_until)
      and st_dwithin(s.location, v_here, p_radius_km * 1000)
    union all
    select 'online', o.platform_id, o.name, null, o.eta_minutes, true, o.search_url,
           o.delivery_fee, o.free_delivery_above, o.handling_fee, o.min_order
    from online_platforms o
    where o.is_active
  ),
  offers as (
    -- every product that could be a basket item, from either kind of seller
    select w.pos, 'shop' as kind, p.store_id as id, p.product_id, p.name_raw, p.name_normalized,
           p.unit, p.price, p.quantity as stock, 'shop' as source, p.updated_at as priced_at,
           similarity(p.name_normalized, w.item) as likeness
    from wanted w
    join products p on p.name_normalized % w.item or w.item <% p.name_normalized
    join sellers s on s.kind = 'shop' and s.id = p.store_id
    where p.quantity > 0
    union all
    select w.pos, 'online', o.platform_id, o.online_product_id, o.name_raw, o.name_normalized,
           o.unit, c.price, null, c.source, c.created_at,
           similarity(o.name_normalized, w.item)
    from wanted w
    join online_products o on o.name_normalized % w.item or w.item <% o.name_normalized
    join online_current_prices c on c.online_product_id = o.online_product_id
    join sellers s on s.kind = 'online' and s.id = o.platform_id
  ),
  close_offers as (
    -- drop weak matches: 'small onion' must not win when others sell 'onion'
    select o.*
    from (select f.*, max(f.likeness) over (partition by f.pos) as best_likeness
          from offers f
          join wanted w on w.pos = f.pos and is_same_product(w.item, f.name_normalized, f.name_raw)) o
    where o.likeness >= 0.7 * o.best_likeness and pack_amount(o.unit) > 0
  ),
  sizes as (
    -- the pack size to compare each item in
    select w.pos, w.item, w.qty,
           coalesce(w.unit,
                    (select o.unit from close_offers o
                     where o.pos = w.pos and o.likeness = o.best_likeness
                     group by o.unit
                     order by count(*) filter (where o.kind = 'shop') desc, count(*) desc, pack_amount(o.unit) desc, o.unit
                     limit 1)) as unit
    from wanted w
  ),
  priced as (
    -- packs needed for the wanted amount, rounded up
    select o.*, z.item, z.unit as wanted_unit,
           ceil(z.qty * pack_amount(z.unit) / pack_amount(o.unit))::integer as packs
    from close_offers o
    join sizes z on z.pos = o.pos and pack_kind(z.unit) = pack_kind(o.unit)
  ),
  best as (
    -- one product per seller and item: closest name, then cheapest
    select distinct on (p.kind, p.id, p.pos) p.*
    from priced p
    where p.stock is null or p.stock >= p.packs
    order by p.kind, p.id, p.pos, p.likeness desc, p.packs * p.price, p.packs, p.product_id
  )
  select s.kind, s.id, s.name, s.dist_km, s.eta, s.open_now, s.url,
         s.fee, s.free_above, s.handling, s.minimum,
         count(*)::integer,
         array(select w.item from wanted w
               where not exists (select 1 from best x where x.kind = s.kind and x.id = s.id and x.pos = w.pos)
               order by w.pos),
         sum(b.packs * b.price),
         jsonb_agg(jsonb_build_object(
           'pos',          b.pos,
           'item',         b.item,
           'wanted_unit',  b.wanted_unit,
           'product_id',   b.product_id,
           'product_name', b.name_raw,
           'name',         b.name_normalized,
           'unit',         b.unit,
           'qty',          b.packs,
           'unit_price',   b.price,
           'line_total',   b.packs * b.price,
           'source',       b.source,
           'priced_at',    b.priced_at) order by b.pos)
  from sellers s
  join best b on b.kind = s.kind and b.id = s.id
  group by s.kind, s.id, s.name, s.dist_km, s.eta, s.open_now, s.url, s.fee, s.free_above, s.handling, s.minimum
  order by count(*) desc,                 -- most items found first
           sum(b.packs * b.price),        -- then cheapest
           s.dist_km nulls last, s.name;  -- then nearest
end;
$$;


-- =====================================================================
-- report_online_price: a customer adds the price they see in an app.
-- Adds the product first if that app doesn't have it yet. A price far
-- from the current one is refused, because it is usually a typing mistake.
-- =====================================================================
create or replace function report_online_price(
  p_platform_id bigint,
  p_name        text,    -- clean English name, e.g. 'tomato'
  p_unit        text,
  p_price       numeric,
  p_user        uuid
)
returns bigint            -- the new price_id
language plpgsql
set search_path = public, extensions
as $$
declare
  v_name    text := lower(trim(p_name));
  v_product bigint;
  v_current numeric;
  v_price   bigint;
begin
  if not exists (select 1 from online_platforms where platform_id = p_platform_id and is_active) then
    raise exception 'online platform % not found', p_platform_id;
  end if;

  insert into online_products (platform_id, name_raw, name_normalized, unit)
  values (p_platform_id, upper(left(v_name, 1)) || substr(v_name, 2), v_name, p_unit)
  on conflict on constraint online_products_name_unit_key do update set unit = excluded.unit  -- returns the existing row
  returning online_product_id into v_product;

  select price into v_current from online_current_prices where online_product_id = v_product;
  if p_price < v_current / 4 or p_price > v_current * 4 then
    raise exception 'That is very different from the price we have (Rs %). Check the price and pack size.', v_current;
  end if;

  insert into online_prices (online_product_id, price, source, reported_by)
  values (v_product, p_price, 'customer', p_user)
  returning price_id into v_price;
  return v_price;
end;
$$;
