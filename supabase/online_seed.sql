-- =====================================================================
-- Kadai: online_seed.sql
-- SAMPLE DATA. Fees and prices for six online apps, made up in a
-- realistic range so the basket comparison can be tried out. They are
-- NOT the apps' real prices, and the website labels them "Sample price".
-- Run after online.sql. Safe to run again: it replaces the sample prices
-- and keeps the prices that customers added.
-- =====================================================================

set search_path = public, extensions;


insert into online_platforms
  (name, search_url, delivery_fee, free_delivery_above, handling_fee, min_order, eta_minutes)
values
  ('Blinkit',          'https://blinkit.com/s/?q={q}',                                     25, 199, 10,  0, 12),
  ('Zepto',            'https://www.zepto.com/search?query={q}',                           30, 199,  8,  0, 10),
  ('Swiggy Instamart', 'https://www.swiggy.com/instamart/search?query={q}',                30, 199, 10,  0, 15),
  ('Amazon Now',       'https://www.amazon.in/s?k={q}&i=nowstore',                         20, 149,  5, 99, 15),
  ('Flipkart Minutes', 'https://www.flipkart.com/search?q={q}&marketplace=HYPERLOCAL',     15, 149,  5, 99, 14),
  ('BigBasket',        'https://www.bigbasket.com/ps/?q={q}',                              30, 249,  5,  0, 20)
on conflict (name) do update
  set search_url          = excluded.search_url,
      delivery_fee        = excluded.delivery_fee,
      free_delivery_above = excluded.free_delivery_above,
      handling_fee        = excluded.handling_fee,
      min_order           = excluded.min_order,
      eta_minutes         = excluded.eta_minutes;


-- Replaces the sample prices; prices that customers added stay.
delete from online_prices where source = 'sample';

-- One row per product and pack size, one price column per app.
-- null: that app doesn't sell it.
with sample (name_raw, name_normalized, unit, blinkit, zepto, instamart, amazon, flipkart, bigbasket) as (values
  -- rice, dal, flour
  ('Ponni Boiled Rice',        'ponni rice',       '1 kg',     69,   67,   70,   62,   61,   64),
  ('Ponni Boiled Rice',        'ponni rice',       '5 kg',    329,  325,  335,  289,  285,  299),
  ('Toor Dal',                 'toor dal',         '500 g',    89,   87,   90, null, null,   84),
  ('Toor Dal',                 'toor dal',         '1 kg',    172,  169,  175,  155,  152,  162),
  ('Urad Dal',                 'urad dal',         '500 g',    78,   76,   79,   72,   71,   74),
  ('Whole Wheat Atta',         'wheat atta',       '1 kg',     62,   60,   63,   54,   52,   57),
  ('Whole Wheat Atta',         'wheat atta',       '5 kg',    269,  265,  275,  239,  235,  249),
  ('Rava (Sooji)',             'rava',             '500 g',    32,   31,   33,   28,   28,   30),
  -- kitchen basics
  ('Sugar',                    'sugar',            '1 kg',     52,   50,   53,   46,   45,   48),
  ('Iodised Salt',             'salt',             '1 kg',     28,   27,   28,   24,   24,   26),
  ('Sunflower Oil Pouch',      'sunflower oil',    '1 l',     155,  152,  157,  142,  139,  148),
  ('Groundnut Oil',            'groundnut oil',    '1 l',     215,  210,  218,  195,  192,  205),
  ('Tea Powder',               'tea powder',       '250 g',   130,  128,  132,  115,  112,  122),
  ('Filter Coffee Powder',     'coffee powder',    '200 g',   155,  149,  158,  135,  132,  142),
  -- milk, eggs, bread, snacks
  ('Toned Milk Pouch',         'toned milk',       '500 ml',   27,   27,   28, null, null,   27),
  ('Toned Milk Carton',        'toned milk',       '1 l',      72,   70,   73,   66,   65,   68),
  ('Curd Cup',                 'curd',             '500 g',    38,   37,   40, null,   35,   36),
  ('Farm Eggs',                'eggs',             '6 pc',     54,   52,   55,   49,   48,   50),
  ('Farm Eggs',                'eggs',             '1 dozen',  98,   95,  102,   89,   86,   92),
  ('Sandwich Bread',           'bread',            '1 pack',   50,   48,   50,   45,   44,   46),
  ('Marie Biscuits',           'marie biscuits',   '1 pack',   32,   30,   32,   28,   27,   30),
  ('Instant Noodles',          'instant noodles',  '1 pack',   15,   14,   15,   13,   13,   14),
  -- vegetables and fruit, mostly in 500 g packs
  ('Tomato Hybrid',            'tomato',           '500 g',    21,   19,   22,   20,   18,   19),
  ('Onion',                    'onion',            '1 kg',     46,   44,   48,   41,   39,   43),
  ('Small Onion (Sambar)',     'small onion',      '500 g',    48,   46,   49, null, null,   44),
  ('Potato',                   'potato',           '1 kg',     44,   42,   45,   39,   37,   41),
  ('Carrot',                   'carrot',           '500 g',    36,   34,   37,   33,   32,   34),
  ('Beans',                    'beans',            '250 g',    26,   25,   27, null, null,   24),
  ('Brinjal',                  'brinjal',          '500 g',    28,   27,   29,   26, null,   26),
  ('Ladies Finger',            'ladies finger',    '500 g',    30,   29,   31,   28,   27,   28),
  ('Green Chilli',             'green chilli',     '100 g',    12,   11,   13,   10,   10,   11),
  ('Ginger',                   'ginger',           '100 g',    18,   17,   19,   16, null,   16),
  ('Garlic',                   'garlic',           '100 g',    32,   30,   33,   28,   27,   29),
  ('Lemon',                    'lemon',            '4 pc',     24,   22,   25, null, null,   22),
  ('Coriander Leaves',         'coriander leaves', '1 pc',     14,   12,   15, null, null,   12),
  ('Coconut',                  'coconut',          '1 pc',     42,   40,   44,   38, null,   39),
  ('Banana',                   'banana',           '6 pc',     38,   36,   39, null, null,   35),
  -- home and personal care
  ('Bath Soap',                'bath soap',        '1 pc',     42,   40,   42,   34,   33,   37),
  ('Toothpaste',               'toothpaste',       '100 g',    62,   60,   63,   52,   50,   56),
  ('Detergent Powder',         'detergent powder', '1 kg',    115,  112,  118,   99,   96,  104),
  ('AA Battery',               'aa battery',       '2 pc',     40,   38,   42,   32,   30, null),
  -- stationery
  ('Ball Pen Blue',            'ball pen',         '5 pc',     50,   48, null,   42,   40, null),
  ('Long Notebook 200 pages',  'long notebook',    '1 pc',     70,   68, null,   58,   55, null)
),
listings as (
  -- turn the price columns into rows, one per app that sells the product
  select o.platform_id, s.name_raw, s.name_normalized, s.unit, v.price
  from sample s
  cross join lateral (values
    ('Blinkit', s.blinkit), ('Zepto', s.zepto), ('Swiggy Instamart', s.instamart),
    ('Amazon Now', s.amazon), ('Flipkart Minutes', s.flipkart), ('BigBasket', s.bigbasket)
  ) as v(platform, price)
  join online_platforms o on o.name = v.platform
  where v.price is not null
),
added as (
  insert into online_products (platform_id, name_raw, name_normalized, unit)
  select platform_id, name_raw, name_normalized, unit from listings
  on conflict on constraint online_products_name_unit_key do update set name_raw = excluded.name_raw
  returning online_product_id, platform_id, name_normalized, unit
)
insert into online_prices (online_product_id, price, source)
select a.online_product_id, l.price, 'sample'
from added a
join listings l using (platform_id, name_normalized, unit);
