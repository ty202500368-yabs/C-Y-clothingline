# System Architecture & Flows

## 1. High-Level Architecture

```mermaid
flowchart LR
    User["Shopper / Admin Browser"] --> React["React.js SPA"]
    React -->|"HTTPS JSON + Auth Token / Guest Cart Token"| PHP["PHP REST API"]
    PHP -->|"PDO Prepared Statements + Transactions"| MySQL[("MySQL Database")]
    PHP -->|"Static Product Images"| Storage["Public Uploads / Media"]
```

- **React.js Frontend:** Manages UI state, selected size/color variants, guest `cart_token` in `localStorage`, and authenticated JWT/Bearer token.
- **PHP Backend:** Stateless JSON API (`Content-Type: application/json`) with CORS headers, input validation, role-based middleware (`requireAuth`, `requireAdmin`), and PDO transactions.
- **MySQL Database:** Enforces relational integrity, unique SKUs, and row-level locking during checkout.

---

## 2. Authentication & Cart Merge Flow
Supports seamless shopping for both guests and logged-in customers without losing cart items.

```mermaid
sequenceDiagram
    participant C as React Client
    participant API as PHP API
    participant DB as MySQL

    Note over C: First visit: generate UUID guest_token
    C->>API: POST /api/cart/items (X-Guest-Token, variant_id, qty)
    API->>DB: Upsert carts(guest_token) & cart_items
    DB-->>API: Updated cart
    API-->>C: 200 OK (Cart items + stock check)

    Note over C: User decides to Log In
    C->>API: POST /api/auth/login (email, password, X-Guest-Token)
    API->>DB: Verify user password_hash
    API->>DB: Merge guest cart_items into user's cart (sum qty capped at stock_qty)
    API->>DB: Delete old guest cart
    API-->>C: 200 OK (JWT token + merged cart)
```

---

## 3. Storefront Variant Selection Flow
1. React fetches `GET /api/products/:slug`.
2. PHP returns product details, gallery images, and all active `product_variants` (size, color_name, color_hex, effective price, `stock_qty`).
3. User picks a **Color** -> React filters available **Sizes** (and switches images if `variant_id` images exist).
4. User picks a **Size** -> React resolves the exact `variant_id`:
   - If `stock_qty === 0`: button displays `"Out of Stock"` (disabled).
   - If `stock_qty <= low_stock_threshold`: badge shows `"Only X left"`.
   - Clicking **Add to Cart** posts `variant_id` and `quantity` to PHP, which verifies `requested_qty <= stock_qty`.

---

## 4. Atomic Checkout & Stock Deduction Flow
To prevent two customers from buying the last hoodie simultaneously, checkout executes inside a single MySQL transaction with `SELECT ... FOR UPDATE`.

```mermaid
flowchart TD
    A["Receive POST /api/orders/checkout"] --> B{"Valid shipping info & cart not empty?"}
    B -- No --> ERR1["Return 422 Validation Error"]
    B -- Yes --> C["BEGIN TRANSACTION"]
    C --> D["Lock variant rows: SELECT stock_qty, price FROM product_variants WHERE id IN (...) FOR UPDATE"]
    D --> E{"Every item active AND stock_qty >= requested qty?"}
    E -- No --> RB["ROLLBACK + Return 409 Conflict (Insufficient Stock)"]
    E -- Yes --> F["Compute subtotal, shipping_fee, total_amount on server"]
    F --> G["INSERT INTO orders + order_items (with SKU/price snapshots)"]
    G --> H["UPDATE product_variants SET stock_qty = stock_qty - qty"]
    H --> I["INSERT INTO inventory_movements (reason = 'order_placed')"]
    I --> J["Clear cart_items for this cart"]
    J --> K["COMMIT TRANSACTION"]
    K --> L["Return 201 Created (order_number & summary)"]
```

> [!IMPORTANT]
> Prices and totals are **always calculated on the PHP server** from the database—never trusted from the React client payload.

---

## 5. Order Lifecycle & Admin Fulfillment

```mermaid
stateDiagram-v2
    [*] --> pending : Order Placed
    pending --> paid : Payment Confirmed
    pending --> cancelled : Cancelled (Restock)
    paid --> processing : Packing Items
    paid --> cancelled : Cancelled (Restock + Refund)
    processing --> shipped : Courier Tracking Added
    shipped --> delivered : Completed
    delivered --> refunded : Return Approved
```

- **Cancellation Restock Rule:** Whenever an Admin (or permitted customer before `shipped`) cancels an order, PHP runs a transaction that updates `orders.status = 'cancelled'`, adds `order_items.quantity` back to `product_variants.stock_qty`, and inserts a positive `inventory_movements` row (`reason = 'order_cancelled'`).

---

## 6. Planned REST API Endpoints

### Public & Auth
- `POST /api/auth/register` — Create customer account
- `POST /api/auth/login` — Login & merge guest cart
- `GET /api/auth/me` — Current user profile (Auth)

### Storefront Catalog
- `GET /api/categories` — Active category tree
- `GET /api/products` — Filter by category, size, color, price, search, pagination
- `GET /api/products/{slug}` — Single product with all variants & images

### Cart
- `GET /api/cart` — Fetch current cart (by Auth user or `X-Guest-Token`)
- `POST /api/cart/items` — Add variant to cart
- `PATCH /api/cart/items/{id}` — Update item quantity
- `DELETE /api/cart/items/{id}` — Remove item

### Checkout & Customer Orders
- `POST /api/orders/checkout` — Create order atomically
- `GET /api/orders` — Logged-in customer's order history
- `GET /api/orders/{orderNumber}` — Order detail (Auth owner or matching `guest_email`)
- `GET /api/addresses` / `POST /api/addresses` / `DELETE /api/addresses/{id}` — Saved addresses

### Admin Dashboard (`role = 'admin'`)
- `GET /api/admin/dashboard` — Sales summary, pending orders count, low-stock variants
- `POST /api/admin/products` / `PATCH /api/admin/products/{id}` — Create/update product
- `POST /api/admin/products/{id}/variants` / `PATCH /api/admin/variants/{id}` — Manage SKUs & restock
- `GET /api/admin/orders` — All orders with status filters
- `PATCH /api/admin/orders/{id}/status` — Update order status, payment status, tracking number
