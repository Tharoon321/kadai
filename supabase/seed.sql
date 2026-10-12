-- =====================================================================
-- Kadai: seed.sql
-- 10 shops around VIT Chennai (about 12.84 N, 80.15 E), 17-20 products
-- each, and 3 delivery partners. Run once, after schema.sql and
-- functions.sql.
--
-- Shop names, people and phone numbers are made up. Coordinates are
-- approximate. Locations are WKT: POINT(longitude latitude).
-- =====================================================================

set search_path = public, extensions;


-- ---------------------------------------------------------------------
-- Stores (owner_id is null: no shopkeeper account yet)
-- Distances are from VIT Chennai main gate, roughly.
-- ---------------------------------------------------------------------
insert into stores (name, phone, address, location, open_time, close_time, wallet_balance) values
  -- kirana
  ('Annai Kirana Stores',              '9000000101', 'Near VIT main gate, Vandalur-Kelambakkam Road, Keelakottaiyur',
   'SRID=4326;POINT(80.1560 12.8395)', '07:00', '22:00', 1000),  -- 0.6 km
  ('Sri Lakshmi Provision Store',      '9000000102', 'Main Road, Mambakkam',
   'SRID=4326;POINT(80.1690 12.8290)', '06:30', '22:30', 1000),  -- 2.4 km
  -- vegetables
  ('Pasumai Vegetables',               '9000000103', 'Bus Stop, Melakottaiyur',
   'SRID=4326;POINT(80.1405 12.8470)', '06:00', '21:00', 1000),  -- 1.3 km
  ('Uzhavan Fresh Vegetables',         '9000000104', 'Mambakkam Junction, Mambakkam',
   'SRID=4326;POINT(80.1655 12.8315)', '06:00', '14:00', 1000),  -- 1.9 km, mornings only
  -- pharmacy
  ('Nalam Pharmacy',                   '9000000105', 'Opposite VIT main gate, Keelakottaiyur',
   'SRID=4326;POINT(80.1520 12.8420)', '08:00', '23:00', 1000),  -- 0.3 km
  ('Arogya Medicals',                  '9000000106', 'Ponmar Main Road, Ponmar',
   'SRID=4326;POINT(80.1755 12.8605)', '07:00', '01:00', 1000),  -- 3.6 km, open past midnight
  -- stationery
  ('Ezhuthu Stationery',               '9000000107', 'Near VIT main gate, Keelakottaiyur',
   'SRID=4326;POINT(80.1545 12.8410)', '09:00', '21:00', 1000),  -- 0.5 km
  ('Campus Corner Stationery & Xerox', '9000000108', 'Melakottaiyur Main Road, Melakottaiyur',
   'SRID=4326;POINT(80.1430 12.8455)', '08:30', '20:30', 1000),  -- 1.0 km
  -- hardware
  ('Thangam Hardwares',                '9000000109', 'Kandigai Main Road, Kandigai',
   'SRID=4326;POINT(80.1290 12.8555)', '09:00', '19:30', 1000),  -- 2.9 km
  ('Velu Hardware & Electricals',      '9000000110', 'Kelambakkam Road, Pudupakkam',
   'SRID=4326;POINT(80.1830 12.8185)', '09:30', '20:00', 1000);  -- 4.3 km


-- ---------------------------------------------------------------------
-- Products. name_raw is how the shop wrote it (some in Tanglish);
-- name_normalized is the clean English name that search uses.
-- Columns: name_raw, name_normalized, unit, price (Rs), quantity in stock
-- ---------------------------------------------------------------------

-- Annai Kirana Stores (closest kirana, a little pricier)
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('Ponni Arisi',                   'ponni rice',      '1 kg',    64,  80),
  ('Thuvaram Paruppu (Toor Dal)',   'toor dal',        '1 kg',   168,  40),
  ('Sugar',                         'sugar',           '1 kg',    48,  60),
  ('Salt',                          'salt',            '1 kg',    25,  50),
  ('Wheat Atta',                    'wheat atta',      '1 kg',    56,  40),
  ('Sunflower Oil',                 'sunflower oil',   '1 l',    158,  30),
  ('Kadalai Ennai (Groundnut Oil)', 'groundnut oil',   '1 l',    212,  20),
  ('Toned Milk',                    'toned milk',      '500 ml',  26,  40),
  ('Curd',                          'curd',            '500 g',   36,  25),
  ('Eggs',                          'eggs',            '1 dozen', 78,  30),
  ('Tea Powder',                    'tea powder',      '250 g',  125,  25),
  ('Filter Coffee Powder',          'coffee powder',   '200 g',  150,  20),
  ('Bread',                         'bread',           '1 pack',  45,  20),
  ('Marie Biscuits',                'marie biscuits',  '1 pack',  30,  40),
  ('Instant Noodles',               'instant noodles', '1 pack',  15,  60),
  ('Bath Soap',                     'bath soap',       '1 pc',    40,  50),
  ('Toothpaste',                    'toothpaste',      '100 g',   60,  30),
  ('Ball Pen (Blue)',               'ball pen',        '1 pc',    12, 100),
  ('Long Notebook 200 pages',       'long notebook',   '1 pc',    65,  30)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Annai Kirana Stores';

-- Sri Lakshmi Provision Store (bigger and cheaper, a bit farther)
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('Ponni Rice',         'ponni rice',       '1 kg',    58, 200),
  ('Toor Dal',           'toor dal',         '1 kg',   159,  60),
  ('Sugar',              'sugar',            '1 kg',    44, 100),
  ('Salt',               'salt',             '1 kg',    22,  80),
  ('Atta',               'wheat atta',       '1 kg',    50,  60),
  ('Sunflower Oil',      'sunflower oil',    '1 l',    149,  40),
  ('Groundnut Oil',      'groundnut oil',    '1 l',    199,  30),
  ('Paal (Toned Milk)',  'toned milk',       '500 ml',  25,  60),
  ('Thayir (Curd)',      'curd',             '500 g',   33,  30),
  ('Eggs',               'eggs',             '1 dozen', 72,  50),
  ('Tea Powder',         'tea powder',       '250 g',  118,  30),
  ('Coffee Powder',      'coffee powder',    '200 g',  138,  25),
  ('Ulundhu (Urad Dal)', 'urad dal',         '1 kg',   145,  40),
  ('Rava',               'rava',             '1 kg',    52,  40),
  ('Detergent Powder',   'detergent powder', '1 kg',   108,  35),
  ('Bath Soap',          'bath soap',        '1 pc',    36,  60),
  ('Toothpaste',         'toothpaste',       '100 g',   56,  40),
  ('Vengayam (Onion)',   'onion',            '1 kg',    42,  50),
  ('Thakkali (Tomato)',  'tomato',           '1 kg',    34,  40),
  ('AA Battery',         'aa battery',       '1 pc',    22,  30)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Sri Lakshmi Provision Store';

-- Pasumai Vegetables
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('Thakkali (Tomato)',             'tomato',           '1 kg',    30,  80),
  ('Big Onion',                     'onion',            '1 kg',    38, 100),
  ('Chinna Vengayam (Small Onion)', 'small onion',      '1 kg',    80,  40),
  ('Urulai Kizhangu (Potato)',      'potato',           '1 kg',    40,  80),
  ('Carrot',                        'carrot',           '1 kg',    60,  40),
  ('Beans',                         'beans',            '1 kg',    80,  30),
  ('Kathirikkai (Brinjal)',         'brinjal',          '1 kg',    45,  30),
  ('Vendakkai (Ladies Finger)',     'ladies finger',    '1 kg',    50,  30),
  ('Murungakkai (Drumstick)',       'drumstick',        '1 pc',    10,  60),
  ('Green Chilli',                  'green chilli',     '100 g',    8,  50),
  ('Ginger',                        'ginger',           '100 g',   15,  40),
  ('Garlic',                        'garlic',           '100 g',   25,  40),
  ('Lemon',                         'lemon',            '1 pc',     5, 100),
  ('Kothamalli (Coriander Leaves)', 'coriander leaves', '1 pc',    10,  40),
  ('Karuveppilai (Curry Leaves)',   'curry leaves',     '1 pc',     5,  50),
  ('Thengai (Coconut)',             'coconut',          '1 pc',    35,  40),
  ('Poovan Banana',                 'banana',           '1 dozen', 60,  20)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Pasumai Vegetables';

-- Uzhavan Fresh Vegetables (cheapest vegetables, open mornings only)
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('Tomato',                 'tomato',        '1 kg',    28, 100),
  ('Onion',                  'onion',         '1 kg',    36, 120),
  ('Small Onion',            'small onion',   '1 kg',    75,  50),
  ('Potato',                 'potato',        '1 kg',    38,  90),
  ('Carrot',                 'carrot',        '1 kg',    64,  35),
  ('Beans',                  'beans',         '1 kg',    75,  30),
  ('Brinjal',                'brinjal',       '1 kg',    42,  40),
  ('Ladies Finger',          'ladies finger', '1 kg',    48,  35),
  ('Drumstick',              'drumstick',     '1 pc',    12,  50),
  ('Green Chilli',           'green chilli',  '100 g',   10,  40),
  ('Ginger',                 'ginger',        '100 g',   14,  40),
  ('Garlic',                 'garlic',        '100 g',   28,  40),
  ('Lemon',                  'lemon',         '1 pc',     4, 120),
  ('Cabbage',                'cabbage',       '1 kg',    35,  30),
  ('Beetroot',               'beetroot',      '1 kg',    50,  25),
  ('Vellarikkai (Cucumber)', 'cucumber',      '1 kg',    40,  30),
  ('Coconut',                'coconut',       '1 pc',    32,  50),
  ('Banana',                 'banana',        '1 dozen', 55,  25)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Uzhavan Fresh Vegetables';

-- Nalam Pharmacy
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('Paracetamol 500 mg',  'paracetamol 500 mg',  '1 strip',  18, 100),
  ('Paracetamol 650 mg',  'paracetamol 650 mg',  '1 strip',  32,  80),
  ('Cetirizine 10 mg',    'cetirizine 10 mg',    '1 strip',  20,  60),
  ('ORS Powder',          'ors powder',          '1 pack',   22,  50),
  ('Cough Syrup',         'cough syrup',         '100 ml',  105,  25),
  ('Antacid Tablets',     'antacid tablets',     '1 strip',  25,  40),
  ('Vitamin C Tablets',   'vitamin c tablets',   '1 strip',  28,  40),
  ('Antiseptic Liquid',   'antiseptic liquid',   '100 ml',   58,  30),
  ('Bandage Strips',      'bandage strips',      '1 pack',   35,  40),
  ('Crepe Bandage',       'crepe bandage',       '1 pc',     95,  15),
  ('Cotton Roll',         'cotton roll',         '50 g',     30,  30),
  ('Hand Sanitizer',      'hand sanitizer',      '100 ml',   50,  30),
  ('Face Mask (5 pcs)',   'face mask',           '1 pack',   50,  40),
  ('Digital Thermometer', 'digital thermometer', '1 pc',    220,  10),
  ('Pain Relief Balm',    'pain relief balm',    '1 pc',     45,  25),
  ('Glucose Powder',      'glucose powder',      '500 g',   135,  20),
  ('Toothpaste',          'toothpaste',          '100 g',    62,  20)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Nalam Pharmacy';

-- Arogya Medicals (open till 1 AM)
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('Paracetamol 500mg',        'paracetamol 500 mg',       '1 strip',  16, 120),
  ('Paracetamol 650mg',        'paracetamol 650 mg',       '1 strip',  30,  90),
  ('Cetirizine 10mg',          'cetirizine 10 mg',         '1 strip',  22,  50),
  ('ORS Sachet',               'ors powder',               '1 pack',   21,  60),
  ('Cough Syrup',              'cough syrup',              '100 ml',   98,  20),
  ('Antacid Tablets',          'antacid tablets',          '1 strip',  24,  40),
  ('Vitamin C Tablets',        'vitamin c tablets',        '1 strip',  30,  30),
  ('Antiseptic Liquid',        'antiseptic liquid',        '100 ml',   55,  25),
  ('Bandage Strips',           'bandage strips',           '1 pack',   32,  50),
  ('Hand Sanitizer',           'hand sanitizer',           '100 ml',   48,  25),
  ('Face Mask (5 pcs)',        'face mask',                '1 pack',   45,  50),
  ('Digital Thermometer',      'digital thermometer',      '1 pc',    199,   8),
  ('Pain Relief Balm',         'pain relief balm',         '1 pc',     42,  30),
  ('Sanitary Pads',            'sanitary pads',            '1 pack',   85,  30),
  ('Baby Diapers',             'baby diapers',             '1 pack',  320,  15),
  ('Mosquito Repellent Cream', 'mosquito repellent cream', '1 pc',     75,  20),
  ('Bath Soap',                'bath soap',                '1 pc',     42,  30)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Arogya Medicals';

-- Ezhuthu Stationery (lab coats are out of stock, to test the stock filter)
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('Ball Pen (Blue)',         'ball pen',              '1 pc',     10, 200),
  ('Gel Pen (Black)',         'gel pen',               '1 pc',     20, 150),
  ('Pencil',                  'pencil',                '1 pc',      6, 200),
  ('Eraser',                  'eraser',                '1 pc',      5, 150),
  ('Sharpener',               'sharpener',             '1 pc',      5, 150),
  ('Long Notebook 200 pages', 'long notebook',         '1 pc',     58, 100),
  ('Record Notebook',         'record notebook',       '1 pc',     75,  80),
  ('A4 Paper (500 sheets)',   'a4 paper',              '1 pack',  310,  20),
  ('Stapler',                 'stapler',               '1 pc',     85,  15),
  ('Stapler Pins',            'stapler pins',          '1 pack',   15,  50),
  ('Glue Stick',              'glue stick',            '1 pc',     25,  40),
  ('Scale 30 cm',             'scale',                 '1 pc',     15,  50),
  ('Highlighter',             'highlighter',           '1 pc',     30,  40),
  ('Sticky Notes',            'sticky notes',          '1 pack',   45,  30),
  ('Scientific Calculator',   'scientific calculator', '1 pc',    720,   8),
  ('Graph Sheets (20)',       'graph sheets',          '1 pack',   40,  30),
  ('Lab Coat',                'lab coat',              '1 pc',    350,   0)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Ezhuthu Stationery';

-- Campus Corner Stationery & Xerox
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('Blue Ball Pen',         'ball pen',              '1 pc',      9, 250),
  ('Black Gel Pen',         'gel pen',               '1 pc',     18, 120),
  ('Pencil',                'pencil',                '1 pc',      5, 200),
  ('Eraser',                'eraser',                '1 pc',      5, 100),
  ('Sharpener',             'sharpener',             '1 pc',      6, 100),
  ('Long Size Notebook',    'long notebook',         '1 pc',     55, 120),
  ('Lab Record Notebook',   'record notebook',       '1 pc',     80,  60),
  ('A4 Sheets 500',         'a4 paper',              '1 pack',  295,  25),
  ('Stapler',               'stapler',               '1 pc',     90,  10),
  ('Stapler Pins',          'stapler pins',          '1 pack',   12,  60),
  ('Glue Stick',            'glue stick',            '1 pc',     22,  50),
  ('Highlighter',           'highlighter',           '1 pc',     28,  40),
  ('Scientific Calculator', 'scientific calculator', '1 pc',    695,   5),
  ('Whiteboard Marker',     'whiteboard marker',     '1 pc',     35,  40),
  ('File Folder',           'file folder',           '1 pc',     20,  60),
  ('Chart Paper',           'chart paper',           '1 pc',     12,  80),
  ('Lab Coat',              'lab coat',              '1 pc',    330,  20)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Campus Corner Stationery & Xerox';

-- Thangam Hardwares
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('LED Bulb 9W',                'led bulb 9w',          '1 pc',    99,  40),
  ('LED Tube Light 20W',         'led tube light 20w',   '1 pc',   299,  15),
  ('Extension Board (4 socket)', 'extension board',      '1 pc',   320,  10),
  ('AA Battery',                 'aa battery',           '1 pc',    20, 100),
  ('AAA Battery',                'aaa battery',          '1 pc',    20,  80),
  ('Insulation Tape',            'insulation tape',      '1 pc',    18,  50),
  ('Copper Wire 1.5 sqmm',       'copper wire 1.5 sqmm', '1 m',     22, 300),
  ('Wall Screws (50)',           'wall screws',          '1 pack',  60,  30),
  ('Iron Nails',                 'iron nails',           '1 kg',    95,  25),
  ('Claw Hammer',                'claw hammer',          '1 pc',   260,   8),
  ('Screwdriver Set',            'screwdriver set',      '1 pack', 180,  10),
  ('Padlock (Medium)',           'padlock',              '1 pc',   240,  12),
  ('Measuring Tape 5 m',         'measuring tape',       '1 pc',   150,  10),
  ('Wall Paint (White)',         'wall paint white',     '1 l',    290,  12),
  ('Paint Brush 2 inch',         'paint brush',          '1 pc',    60,  20),
  ('Water Tap',                  'water tap',            '1 pc',   210,  12),
  ('PVC Pipe 1 inch',            'pvc pipe',             '1 m',     55,  60)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Thangam Hardwares';

-- Velu Hardware & Electricals
insert into products (store_id, name_raw, name_normalized, unit, price, quantity)
select s.store_id, v.*
from stores s
cross join (values
  ('LED Bulb 9 Watt',        'led bulb 9w',          '1 pc',    89,  50),
  ('LED Tube Light 20 Watt', 'led tube light 20w',   '1 pc',   315,  10),
  ('Extension Board',        'extension board',      '1 pc',   299,  12),
  ('AA Battery',             'aa battery',           '1 pc',    18,  80),
  ('AAA Battery',            'aaa battery',          '1 pc',    19,  80),
  ('Insulation Tape',        'insulation tape',      '1 pc',    15,  60),
  ('Copper Wire 1.5 sqmm',   'copper wire 1.5 sqmm', '1 m',     20, 400),
  ('Wall Screws (50)',       'wall screws',          '1 pack',  55,  30),
  ('Iron Nails',             'iron nails',           '1 kg',    90,  30),
  ('Claw Hammer',            'claw hammer',          '1 pc',   275,   6),
  ('Screwdriver Set',        'screwdriver set',      '1 pack', 170,   8),
  ('Padlock',                'padlock',              '1 pc',   225,  15),
  ('Measuring Tape',         'measuring tape',       '1 pc',   140,  12),
  ('Fan Capacitor',          'fan capacitor',        '1 pc',    85,  20),
  ('Switch 6A',              'switch 6a',            '1 pc',    35,  50),
  ('Socket 6A',              'socket 6a',            '1 pc',    45,  40),
  ('Nylon Rope (10 m)',      'nylon rope',           '1 pack',  70,  20)
) as v(name_raw, name_normalized, unit, price, quantity)
where s.name = 'Velu Hardware & Electricals';


-- ---------------------------------------------------------------------
-- Delivery partners.
-- profiles.user_id must exist in auth.users, so each partner first gets
-- an auth.users row. These rows have NO password, so nobody can log in
-- as them; they exist so partner search has data. Real partners sign up
-- through the app later. The .test domain never receives email.
-- The token columns are set to '' because the Auth service can't read
-- NULL there.
-- ---------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
values
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000001',
   'authenticated', 'authenticated', 'partner1@kadai.test',
   '{"provider": "email", "providers": ["email"]}',
   '{"full_name": "Karthik R", "phone": "9000000201", "role": "delivery"}',
   now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000002',
   'authenticated', 'authenticated', 'partner2@kadai.test',
   '{"provider": "email", "providers": ["email"]}',
   '{"full_name": "Selvi M", "phone": "9000000202", "role": "delivery"}',
   now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000003',
   'authenticated', 'authenticated', 'partner3@kadai.test',
   '{"provider": "email", "providers": ["email"]}',
   '{"full_name": "Arun P", "phone": "9000000203", "role": "delivery"}',
   now(), now(), '', '', '', '')
on conflict (id) do nothing;

-- The on_auth_user_created trigger has already made these profiles.
-- This upsert makes sure they are right even if the trigger is missing.
insert into profiles (user_id, full_name, phone, role) values
  ('a0000000-0000-4000-8000-000000000001', 'Karthik R', '9000000201', 'delivery'),
  ('a0000000-0000-4000-8000-000000000002', 'Selvi M',   '9000000202', 'delivery'),
  ('a0000000-0000-4000-8000-000000000003', 'Arun P',    '9000000203', 'delivery')
on conflict (user_id) do update
  set full_name = excluded.full_name,
      phone     = excluded.phone,
      role      = excluded.role;

-- Positions near VIT. Arun is off duty, to test the availability filter.
insert into delivery_partners (partner_id, location, is_available) values
  ('a0000000-0000-4000-8000-000000000001', 'SRID=4326;POINT(80.1480 12.8450)', true),   -- Karthik, Melakottaiyur side
  ('a0000000-0000-4000-8000-000000000002', 'SRID=4326;POINT(80.1600 12.8360)', true),   -- Selvi, Keelakottaiyur side
  ('a0000000-0000-4000-8000-000000000003', 'SRID=4326;POINT(80.1350 12.8550)', false)   -- Arun, Kandigai side, off duty
on conflict (partner_id) do update
  set location     = excluded.location,
      is_available = excluded.is_available;
