# Kadai — 5-minute demo script

Shows every feature in one run: customer, shopkeeper, delivery partner and admin, then the database.

## Set up before recording (10 minutes, once)

1. **Time of day:** record between 7 AM and 10 PM, while Annai Kirana Stores and Sri Lakshmi Provision Store are open.
2. **Accounts:** create four in **Supabase → Authentication → Users → Add user**, ticking *Auto Confirm User*:
   `cust@kadai.test`, `shop@kadai.test`, `rider@kadai.test`, `admin@kadai.test`.
3. **Roles:** in the SQL editor, give each account its role and put the stage in place:

   ```sql
   -- roles and names
   update profiles set role = 'shopkeeper', full_name = 'Lakshmi'      where user_id = (select id from auth.users where email = 'shop@kadai.test');
   update profiles set role = 'delivery',   full_name = 'Ravi', phone = '9000000401' where user_id = (select id from auth.users where email = 'rider@kadai.test');
   update profiles set role = 'admin',      full_name = 'Kadai Admin'  where user_id = (select id from auth.users where email = 'admin@kadai.test');
   update profiles set full_name = 'Priya', phone = '9000000402'      where user_id = (select id from auth.users where email = 'cust@kadai.test');

   -- the shopkeeper owns Sri Lakshmi (the cheapest full basket)
   update stores set owner_id = (select id from auth.users where email = 'shop@kadai.test')
   where name = 'Sri Lakshmi Provision Store';

   -- Ravi is the only free partner, standing near Sri Lakshmi
   insert into delivery_partners (partner_id, location, is_available)
   select id, 'SRID=4326;POINT(80.1680 12.8300)', true from auth.users where email = 'rider@kadai.test'
   on conflict (partner_id) do update set location = excluded.location, is_available = true;
   update delivery_partners set is_available = false where partner_id::text like 'a0000000%';
   ```
4. **Browsers:** open three windows side by side:
   - Window A (normal), logged in as **cust**.
   - Window B (incognito), logged in as **shop**.
   - Window C (another browser), logged in as **rider**; log in as **admin** in this window later.
5. **Wake the backend:** open the backend's `/health` once, so the free Render server is awake.
6. **Clean start:** in window A, empty the basket.

## Recording (about 5:00)

| Time | Window | Do this | Say this |
|---|---|---|---|
| 0:00 | A | Home page. | "Kadai finds products in shops near you in Chennai. The database is Supabase Postgres with PostGIS." |
| 0:15 | A | Click **Use my location** (or keep VIT Chennai). Search **thakkali**. | "I typed Tanglish. The AI only cleans the text; searching and sorting happen in SQL." Point at "results for tomato". |
| 0:35 | A | Click **Cheapest**, then **Nearest**. Point at the map and a **Closed now** tag if one shows. | "Distance comes from PostGIS, and a GIST index makes it fast." |
| 0:50 | A | Search **paracetmol** (typo). | "A trigram GIN index matches typos." |
| 1:00 | A | Click **+ Add to basket**, then on Basket add **onion**, **toned milk** and **eggs**. Click **Compare shops**. | "One SQL function, compare_basket, checks every nearby shop with a LATERAL join." Read the 💡 note: "Python works out the numbers; the AI only writes the sentence." |
| 1:30 | A | On **Sri Lakshmi** (Best choice) click **See items**, **Order here**, choose **Kadai delivery partner**, **Place order**. | "Placing the order is one transaction: the order, its items and the stock change, plus assigning the nearest free partner." Show the tracker with Ravi's name. |
| 2:00 | B | Shopkeeper: the 🔔 shows a new order. Go to **Orders**, open it, click **Confirm order**, then **Mark packed**. | "A trigger notifies the shop. The status rules allow only valid next steps." |
| 2:25 | C | Rider: the **Deliveries** page shows the job. Click **Picked up from shop**, **I'm on the way**, **Delivered**. | "The partner was picked with the nearest-neighbour operator and locked with FOR UPDATE SKIP LOCKED, so two orders can never get the same partner." |
| 2:50 | A | The tracker has moved to **Delivered** by itself (it checks every 10 seconds). | "Delivering frees the partner again, in the same transaction." |
| 3:00 | B | **Products**: type `jaggery 1kg 90rs 15 packets`, click **Read**, check the fields, **Save**. Change a price, **Save**. | "The AI reads the sentence into fields; the shopkeeper checks them. Changing a price is logged by a trigger in price_history." |
| 3:25 | A | Open Sri Lakshmi's page, click **Report price** on Toor Dal, enter **175**, **Send report**. | "The listed price is read from the database, never trusted from the app." Point at the AI note with the percentage worked out in Python. |
| 3:45 | C | Log out, log in as **admin**. **Complaints**: show the store's count and the suggested tier, click **Approve**. | "Suggested tier: 1 warning, 2 fine, 3 suspend, 4 or more block, from the store_complaint_stats view." |
| 4:00 | C | The penalty window opens on **Warning**. Switch to **Fine from wallet** to show an override, then switch back and **Apply penalty**. | "Penalty, store status, wallet and the owner's notification change in one transaction." |
| 4:15 | C | **Stores**: filter **Warned**, show Sri Lakshmi, click **Reinstate**. | "Admins can override and undo." |
| 4:25 | Supabase | SQL editor: run `select * from store_complaint_stats order by approved_last_90_days desc;` and `select * from price_history order by changed_at desc limit 3;` | "The view and the trigger's rows." |
| 4:40 | Supabase / docs | Show `docs/er-diagram.md` rendered (or mermaid.live). | "11 tables, normalised to 3NF, with PK, FK, CHECK and UNIQUE constraints and row-level security on every table." |
| 4:55 | — | End. | "Thanks!" |

## If something goes wrong while recording

| Problem | Fix |
|---|---|
| "Not enough stock" or "closed now" | Pick another shop, or record during opening hours. |
| No partner assigned | Check Ravi is still `is_available` and the seed partners are off duty (step 3); then the shop can click **Find a partner now**. |
| The first request is slow | The free Render server was asleep; open `/health` again just before recording. |
| AI note looks plain | OpenRouter is down or out of free credits. The app falls back to plain sentences; say so, it's a feature. |
