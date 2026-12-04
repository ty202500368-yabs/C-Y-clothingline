# Database Schema Design (MySQL / MariaDB)

## 1. Design Principles
- **Engine & Encoding:** All tables use `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci` for ACID transactions, foreign keys, and full Unicode support.
- **Clothing Variant Model:** A `product` represents the garment design (e.g., *Heavyweight Boxy Hoodie*), while `product_variants` holds sellable **Size + Color + SKU** combinations with individual stock counts and optional price overrides.
- **Historical Snapshots:** `orders` and `order_items` store snapshot fields (shipping address, product name, SKU, size, color, unit price) so later catalog edits or address deletions never corrupt past invoices.
- **Guest + Authenticated Continuity:** `carts` and `orders` allow nullable `user_id` paired with `guest_token` / `guest_email` so guests can shop and check out without forcing registration.
- **Inventory Auditability:** Every stock change (sale, cancellation restock, manual restock) is recorded in `inventory_movements`.

---

## 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    users {
        bigint id PK
        varchar name
        varchar email UK
        varchar password_hash
        varchar phone
        enum role
        timestamp created_at
        timestamp updated_at
    }

    addresses {
        bigint id PK
        bigint user_id FK
        varchar label
        varchar recipient_name
        varchar phone
        varchar street_line1
        varchar street_line2
        varchar city
        varchar state_province
        varchar postal_code
        varchar country
        tinyint is_default
        timestamp created_at
        timestamp updated_at
    }

    categories {
        bigint id PK
        bigint parent_id FK
        varchar name
        varchar slug UK
        text description
        int sort_order
        tinyint is_active
        timestamp created_at
        timestamp updated_at
    }

    products {
        bigint id PK
        bigint category_id FK
        varchar name
        varchar slug UK
        text description
        text material_care
        varchar fit_type
        decimal base_price
        enum status
        timestamp created_at
        timestamp updated_at
    }

    product_variants {
        bigint id PK
        bigint product_id FK
        varchar sku UK
        varchar size
        varchar color_name
        char color_hex
        decimal price_override
        int stock_qty
        int low_stock_threshold
        tinyint is_active
        timestamp created_at
        timestamp updated_at
    }

    product_images {
        bigint id PK
        bigint product_id FK
        bigint variant_id FK
        varchar image_url
        varchar alt_text
        tinyint is_primary
        int sort_order
        timestamp created_at
    }

    carts {
        bigint id PK
        bigint user_id FK
        char guest_token UK
        timestamp created_at
        timestamp updated_at
    }

    cart_items {
        bigint id PK
        bigint cart_id FK
        bigint variant_id FK
        int quantity
        timestamp created_at
        timestamp updated_at
    }

    orders {
        bigint id PK
        varchar order_number UK
        bigint user_id FK
        varchar guest_email
        enum status
        enum payment_status
        varchar payment_method
        decimal subtotal
        decimal shipping_fee
        decimal discount_amount
        decimal total_amount
        varchar shipping_name
        varchar shipping_phone
        varchar shipping_line1
        varchar shipping_line2
        varchar shipping_city
        varchar shipping_state
        varchar shipping_postal_code
        varchar shipping_country
        varchar tracking_number
        text notes
        timestamp created_at
        timestamp updated_at
    }

    order_items {
        bigint id PK
        bigint order_id FK
        bigint variant_id FK
        varchar product_name_snapshot
        varchar sku_snapshot
        varchar size_snapshot
        varchar color_snapshot
        decimal unit_price
        int quantity
        decimal line_total
    }

    inventory_movements {
        bigint id PK
        bigint variant_id FK
        bigint order_id FK
        int change_qty
        enum reason
        varchar notes
        timestamp created_at
    }

    users ||--o{ addresses : "saves"
    users ||--o| carts : "owns"
    users ||--o{ orders : "places"

    categories ||--o{ categories : "parent of"
    categories ||--o{ products : "contains"

    products ||--o{ product_variants : "has SKUs"
    products ||--o{ product_images : "has gallery"
    product_variants ||--o{ product_images : "optional color image"

    carts ||--o{ cart_items : "holds"
    product_variants ||--o{ cart_items : "added to"

    orders ||--o{ order_items : "contains"
    product_variants ||--o{ order_items : "referenced by"

    product_variants ||--o{ inventory_movements : "tracks"
    orders ||--o{ inventory_movements : "triggers"
```

---

## 3. Table Specifications

### 3.1 Users & Addresses

#### `users`
Stores both customers and admins.
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `name` — `VARCHAR(120) NOT NULL`
- `email` — `VARCHAR(191) NOT NULL UNIQUE`
- `password_hash` — `VARCHAR(255) NOT NULL` (PHP `password_hash(..., PASSWORD_DEFAULT)`)
- `phone` — `VARCHAR(30) NULL`
- `role` — `ENUM('customer', 'admin') NOT NULL DEFAULT 'customer'`
- `created_at`, `updated_at` — `TIMESTAMP`

#### `addresses`
Saved shipping addresses for registered customers.
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `user_id` — `BIGINT UNSIGNED NOT NULL` (FK -> `users.id ON DELETE CASCADE`)
- `label` — `VARCHAR(50) NULL` (e.g., `Home`, `Work`)
- `recipient_name` — `VARCHAR(120) NOT NULL`
- `phone` — `VARCHAR(30) NOT NULL`
- `street_line1` — `VARCHAR(255) NOT NULL`
- `street_line2` — `VARCHAR(255) NULL`
- `city` — `VARCHAR(100) NOT NULL`
- `state_province` — `VARCHAR(100) NOT NULL`
- `postal_code` — `VARCHAR(30) NOT NULL`
- `country` — `VARCHAR(80) NOT NULL`
- `is_default` — `TINYINT(1) NOT NULL DEFAULT 0`
- `created_at`, `updated_at` — `TIMESTAMP`

---

### 3.2 Catalog & Clothing Variants

#### `categories`
Supports top-level categories (Tops, Bottoms, Outerwear) and optional subcategories via `parent_id`.
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `parent_id` — `BIGINT UNSIGNED NULL` (FK -> `categories.id ON DELETE SET NULL`)
- `name` — `VARCHAR(100) NOT NULL`
- `slug` — `VARCHAR(120) NOT NULL UNIQUE`
- `description` — `TEXT NULL`
- `sort_order` — `INT NOT NULL DEFAULT 0`
- `is_active` — `TINYINT(1) NOT NULL DEFAULT 1`
- `created_at`, `updated_at` — `TIMESTAMP`

#### `products`
Core garment/apparel entry.
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `category_id` — `BIGINT UNSIGNED NULL` (FK -> `categories.id ON DELETE SET NULL`)
- `name` — `VARCHAR(180) NOT NULL`
- `slug` — `VARCHAR(200) NOT NULL UNIQUE`
- `description` — `TEXT NULL`
- `material_care` — `TEXT NULL` (e.g., `"100% 420gsm French Terry Cotton. Cold wash."`)
- `fit_type` — `VARCHAR(60) NULL` (e.g., `Oversized`, `Boxy`, `Relaxed`, `Slim`)
- `base_price` — `DECIMAL(10,2) NOT NULL`
- `status` — `ENUM('draft', 'active', 'archived') NOT NULL DEFAULT 'draft'`
- `created_at`, `updated_at` — `TIMESTAMP`

#### `product_variants`
Sellable SKU per size and color combination.
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `product_id` — `BIGINT UNSIGNED NOT NULL` (FK -> `products.id ON DELETE CASCADE`)
- `sku` — `VARCHAR(64) NOT NULL UNIQUE` (e.g., `HOD-BLK-L`)
- `size` — `VARCHAR(20) NOT NULL` (e.g., `XS`, `S`, `M`, `L`, `XL`, `XXL`, `One Size`)
- `color_name` — `VARCHAR(50) NOT NULL` (e.g., `Washed Black`, `Cream`)
- `color_hex` — `CHAR(7) NULL` (e.g., `#1C1C1C`)
- `price_override` — `DECIMAL(10,2) NULL` (if `NULL`, use `products.base_price`)
- `stock_qty` — `INT UNSIGNED NOT NULL DEFAULT 0`
- `low_stock_threshold` — `INT UNSIGNED NOT NULL DEFAULT 5`
- `is_active` — `TINYINT(1) NOT NULL DEFAULT 1`
- `created_at`, `updated_at` — `TIMESTAMP`
- **Unique constraint:** `UNIQUE (product_id, size, color_name)`

#### `product_images`
Gallery images for the product or tied to a specific variant/colorway.
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `product_id` — `BIGINT UNSIGNED NOT NULL` (FK -> `products.id ON DELETE CASCADE`)
- `variant_id` — `BIGINT UNSIGNED NULL` (FK -> `product_variants.id ON DELETE SET NULL`)
- `image_url` — `VARCHAR(500) NOT NULL`
- `alt_text` — `VARCHAR(255) NULL`
- `is_primary` — `TINYINT(1) NOT NULL DEFAULT 0`
- `sort_order` — `INT NOT NULL DEFAULT 0`
- `created_at` — `TIMESTAMP`

---

### 3.3 Shopping Cart (Guest & Registered)

#### `carts`
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `user_id` — `BIGINT UNSIGNED NULL UNIQUE` (FK -> `users.id ON DELETE CASCADE`)
- `guest_token` — `CHAR(36) NULL UNIQUE` (UUID stored in browser `localStorage` / cookie)
- `created_at`, `updated_at` — `TIMESTAMP`

#### `cart_items`
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `cart_id` — `BIGINT UNSIGNED NOT NULL` (FK -> `carts.id ON DELETE CASCADE`)
- `variant_id` — `BIGINT UNSIGNED NOT NULL` (FK -> `product_variants.id ON DELETE CASCADE`)
- `quantity` — `INT UNSIGNED NOT NULL`
- `created_at`, `updated_at` — `TIMESTAMP`
- **Unique constraint:** `UNIQUE (cart_id, variant_id)`

---

### 3.4 Orders, Line Items & Inventory Audit

#### `orders`
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `order_number` — `VARCHAR(32) NOT NULL UNIQUE` (e.g., `ORD-20261130-0001`)
- `user_id` — `BIGINT UNSIGNED NULL` (FK -> `users.id ON DELETE SET NULL`)
- `guest_email` — `VARCHAR(191) NULL`
- `status` — `ENUM('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded') NOT NULL DEFAULT 'pending'`
- `payment_status` — `ENUM('unpaid', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'unpaid'`
- `payment_method` — `VARCHAR(40) NOT NULL DEFAULT 'cod'` (e.g., `cod`, `card`, `gcash`, `bank_transfer`)
- `subtotal` — `DECIMAL(10,2) NOT NULL`
- `shipping_fee` — `DECIMAL(10,2) NOT NULL DEFAULT 0.00`
- `discount_amount` — `DECIMAL(10,2) NOT NULL DEFAULT 0.00`
- `total_amount` — `DECIMAL(10,2) NOT NULL`
- **Shipping Snapshot Columns:**
  - `shipping_name` — `VARCHAR(120) NOT NULL`
  - `shipping_phone` — `VARCHAR(30) NOT NULL`
  - `shipping_line1` — `VARCHAR(255) NOT NULL`
  - `shipping_line2` — `VARCHAR(255) NULL`
  - `shipping_city` — `VARCHAR(100) NOT NULL`
  - `shipping_state` — `VARCHAR(100) NOT NULL`
  - `shipping_postal_code` — `VARCHAR(30) NOT NULL`
  - `shipping_country` — `VARCHAR(80) NOT NULL`
- `tracking_number` — `VARCHAR(120) NULL`
- `notes` — `TEXT NULL`
- `created_at`, `updated_at` — `TIMESTAMP`

#### `order_items`
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `order_id` — `BIGINT UNSIGNED NOT NULL` (FK -> `orders.id ON DELETE CASCADE`)
- `variant_id` — `BIGINT UNSIGNED NULL` (FK -> `product_variants.id ON DELETE SET NULL`)
- `product_name_snapshot` — `VARCHAR(180) NOT NULL`
- `sku_snapshot` — `VARCHAR(64) NOT NULL`
- `size_snapshot` — `VARCHAR(20) NOT NULL`
- `color_snapshot` — `VARCHAR(50) NOT NULL`
- `unit_price` — `DECIMAL(10,2) NOT NULL`
- `quantity` — `INT UNSIGNED NOT NULL`
- `line_total` — `DECIMAL(10,2) NOT NULL`

#### `inventory_movements`
Tracks every adjustment to `product_variants.stock_qty`.
- `id` — `BIGINT UNSIGNED PK AUTO_INCREMENT`
- `variant_id` — `BIGINT UNSIGNED NOT NULL` (FK -> `product_variants.id ON DELETE CASCADE`)
- `order_id` — `BIGINT UNSIGNED NULL` (FK -> `orders.id ON DELETE SET NULL`)
- `change_qty` — `INT NOT NULL` (negative for deductions, positive for restocks)
- `reason` — `ENUM('initial_stock', 'restock', 'order_placed', 'order_cancelled', 'manual_adjustment') NOT NULL`
- `notes` — `VARCHAR(255) NULL`
- `created_at` — `TIMESTAMP`

---

## 4. Key Indexes
- `products(category_id, status)` — fast storefront filtering by active category.
- `product_variants(product_id, is_active)` — fast variant lookup per garment.
- `orders(user_id, created_at)` — fast customer order history.
- `orders(order_number, guest_email)` — fast guest order lookup.
- `orders(status, created_at)` — fast admin fulfillment queue.
- `inventory_movements(variant_id, created_at)` — fast stock audit trail.
