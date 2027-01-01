# Kadai — ER diagram

All 14 tables (11 in `supabase/schema.sql`, 3 for online apps in `supabase/online.sql`), plus Supabase's own `auth.users` that `profiles` hangs off.
GitHub, VS Code (with a Mermaid extension) and https://mermaid.live render the diagram below.

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "has app profile"
    PROFILES |o--o{ STORES : "owns"
    STORES ||--o{ PRODUCTS : "sells"
    PRODUCTS ||--o{ PRICE_HISTORY : "price changes"
    PROFILES ||--o{ ORDERS : "places"
    STORES ||--o{ ORDERS : "receives"
    ORDERS ||--|{ ORDER_ITEMS : "contains"
    PRODUCTS ||--o{ ORDER_ITEMS : "ordered as"
    PROFILES ||--o{ COMPLAINTS : "files"
    STORES ||--o{ COMPLAINTS : "is reported in"
    PRODUCTS |o--o{ COMPLAINTS : "is about"
    PROFILES |o--o{ COMPLAINTS : "resolves (admin)"
    STORES ||--o{ PENALTIES : "receives"
    COMPLAINTS |o--o| PENALTIES : "leads to"
    PROFILES ||--o{ PENALTIES : "applies (admin)"
    PROFILES ||--o| DELIVERY_PARTNERS : "is a"
    ORDERS ||--o| DELIVERIES : "delivered by"
    DELIVERY_PARTNERS |o--o{ DELIVERIES : "carries"
    PROFILES ||--o{ NOTIFICATIONS : "receives"
    ONLINE_PLATFORMS ||--o{ ONLINE_PRODUCTS : "sells"
    ONLINE_PRODUCTS ||--o{ ONLINE_PRICES : "price seen"
    PROFILES |o--o{ ONLINE_PRICES : "adds (customer)"

    AUTH_USERS {
        uuid id PK "managed by Supabase Auth"
        text email
    }
    PROFILES {
        uuid user_id PK, FK "-> auth.users"
        text full_name "NOT NULL"
        text phone UK "10 digits, optional"
        text role "customer | shopkeeper | admin | delivery"
    }
    STORES {
        bigint store_id PK
        uuid owner_id FK "-> profiles, NULL for seed shops"
        text name "UNIQUE with address"
        text phone "10 digits"
        text address
        geography location "Point 4326, GIST index"
        time open_time
        time close_time "may be after midnight"
        text status "active | warned | suspended | blocked"
        timestamptz suspended_until "set only when suspended"
        numeric wallet_balance "fines come out of this"
        timestamptz created_at
    }
    PRODUCTS {
        bigint product_id PK
        bigint store_id FK "-> stores"
        text name_raw "as the shop typed it"
        text name_normalized "lowercase English, trigram GIN index"
        text unit "e.g. 5 kg, CHECK format"
        numeric price "> 0"
        integer quantity ">= 0"
        timestamptz updated_at "trigger"
    }
    PRICE_HISTORY {
        bigint id PK
        bigint product_id FK "-> products"
        numeric old_price
        numeric new_price "<> old_price"
        timestamptz changed_at
    }
    ORDERS {
        bigint order_id PK
        uuid customer_id FK "-> profiles"
        bigint store_id FK "-> stores"
        numeric total_amount "set by place_order"
        text delivery_mode "pickup | store_delivery | app_delivery"
        text status "CHECK allowed per mode"
        text pickup_code "4 digits"
        timestamptz created_at
    }
    ORDER_ITEMS {
        bigint order_id PK, FK "-> orders"
        bigint product_id PK, FK "-> products"
        integer qty "> 0"
        numeric unit_price "price when ordered"
    }
    COMPLAINTS {
        bigint complaint_id PK
        uuid customer_id FK "-> profiles"
        bigint store_id FK "-> stores"
        bigint product_id FK "(product_id, store_id) -> products"
        numeric claimed_price "what the shop charged"
        numeric app_price_at_time "what Kadai showed"
        text photo_url
        text ai_note
        text status "pending | approved | dismissed"
        uuid resolved_by FK "-> profiles (admin)"
        timestamptz resolved_at
        timestamptz created_at
    }
    PENALTIES {
        bigint penalty_id PK
        bigint store_id FK "-> stores"
        bigint complaint_id FK, UK "(complaint_id, store_id) -> complaints"
        text type "warning | fine | suspend | block"
        numeric fine_amount "only for fines"
        uuid applied_by FK "-> profiles (admin)"
        timestamptz applied_at
    }
    DELIVERY_PARTNERS {
        uuid partner_id PK, FK "-> profiles"
        geography location "Point 4326, GIST index"
        boolean is_available
    }
    DELIVERIES {
        bigint delivery_id PK
        bigint order_id FK, UK "-> orders"
        uuid partner_id FK "-> delivery_partners"
        timestamptz assigned_at
        timestamptz picked_up_at
        timestamptz delivered_at
        text status "unassigned | assigned | picked_up | delivered | cancelled"
    }
    NOTIFICATIONS {
        bigint notif_id PK
        uuid user_id FK "-> profiles"
        text type "order | delivery | complaint | penalty | system"
        text message
        boolean is_read
        timestamptz created_at
    }
    ONLINE_PLATFORMS {
        bigint platform_id PK
        text name UK "e.g. Zepto"
        text search_url "{q} is the product name"
        numeric delivery_fee
        numeric free_delivery_above "NULL: never free"
        numeric handling_fee
        numeric min_order
        integer eta_minutes
        boolean is_active
    }
    ONLINE_PRODUCTS {
        bigint online_product_id PK
        bigint platform_id FK "-> online_platforms"
        text name_raw
        text name_normalized "UNIQUE with platform and unit"
        text unit "same format as products"
    }
    ONLINE_PRICES {
        bigint price_id PK
        bigint online_product_id FK "-> online_products"
        numeric price "> 0"
        text source "sample | customer"
        uuid reported_by FK "-> profiles, only for customer prices"
        timestamptz created_at
    }
```

## Reading the diagram

| Relationship | Cardinality | Why |
|---|---|---|
| auth.users – profiles | 1 : 1 | Every login gets exactly one profile, created by the `on_auth_user_created` trigger. |
| profiles – stores | 0..1 : many | A shopkeeper can own several shops; seed shops have no owner yet. |
| stores – products | 1 : many | Each listing belongs to one shop. |
| orders – products | many : many | Resolved by `order_items` (composite PK `order_id, product_id`). |
| complaints – penalties | 0..1 : 0..1 | `UNIQUE (complaint_id)`: a complaint leads to at most one penalty; an admin can also penalise without one. |
| online_products – online_prices | 1 : many | Prices are only added, never changed, so history is kept; a view picks the current one. |
| profiles – delivery_partners | 1 : 0..1 | Only users with role `delivery` get a row (enforced by a role-check trigger). |
| orders – deliveries | 1 : 0..1 | `UNIQUE (order_id)`: only app-delivery orders get a delivery row. |

## Keys and constraints

- **Composite primary key:** `order_items (order_id, product_id)`, so no JSON for order lines.
- **Composite foreign keys** check that a complaint's product belongs to the same store, and a penalty's complaint is about the same store: `complaints (product_id, store_id) -> products` and `penalties (complaint_id, store_id) -> complaints`. They use `ON DELETE SET NULL (product_id)` / `(complaint_id)`, so only that one column is cleared.
- **Multi-column CHECKs:**
  - `orders_mode_status_check`: a pickup order can never be `delivered`.
  - `stores_suspension_check`: `suspended_until` is set exactly when the store is suspended.
  - `deliveries_partner_check` and the time-order checks on deliveries.
  - `penalties_fine_check`: only fines have an amount.
- **Partial unique index:** `deliveries_one_active_per_partner`, so a partner has at most one active job.
- **Role rules across tables:** CHECK can't look at another table, so triggers using `require_role()` make sure store owners are shopkeepers, partners have role delivery, and only admins resolve complaints or apply penalties.

## Normalisation notes (3NF)

Every non-key column depends on the whole key and nothing else, with three deliberate, documented exceptions:

1. **`complaints.store_id`** could be found through `product_id`, but the product may be deleted later (`product_id` then becomes NULL) and the complaint must still count against the store. The composite FK keeps the two consistent while the product exists.
2. **`order_items.unit_price`** is a historical snapshot. It is the price at the time of ordering, not the current `products.price`, so it is not redundant.
3. **`orders.total_amount`** is derived from `order_items`, but it is written only inside the `place_order` transaction together with the items. It keeps order lists fast and records exactly what the customer agreed to pay.

`store_complaint_stats` is a **view**, not a table, so complaint counts are never stored twice. `online_current_prices` is a view for the same reason.
