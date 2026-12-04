# Project Overview — Clothing Line E-Commerce Web App

## 1. Vision & Tech Stack
A full-stack e-commerce web application built specifically for a clothing line, supporting product variants (sizes, colors, SKUs), real-time inventory tracking, guest and registered customer checkout, and an admin dashboard.

| Layer | Technology | Notes |
| --- | --- | --- |
| **Frontend** | React.js | Single-Page Application (SPA) consuming JSON APIs |
| **Backend** | PHP (8.x+) | RESTful API using PDO with prepared statements |
| **Database** | MySQL / MariaDB | `InnoDB` engine, `utf8mb4_unicode_ci` charset |

---

## 2. MVP Scope (Phase 1)

### Storefront (Guest & Customer)
- **Catalog & Collections:** Browse clothing items by category (e.g., Tops, Hoodies, Bottoms, Outerwear, Accessories) and collection/drop.
- **Product Detail & Variants:** Select **Color** and **Size** combinations, view variant-specific stock availability, pricing, and product gallery images.
- **Shopping Cart:** Add, update quantities, and remove items. Supports **guest carts** (persisted via cart token) that seamlessly merge into a user's cart upon login.
- **Checkout & Orders:**
  - Supports **Guest Checkout** (email + shipping address) and **Registered Customer Checkout** (saved addresses + order history).
  - Atomic stock validation & deduction inside a database transaction so two buyers cannot oversell the last item.
  - Order confirmation & order status tracking (by order number + email for guests, or via account history for logged-in users).

### User Accounts
- Registration, login, logout, and profile management.
- Saved shipping addresses (with default address flag).
- Order history and order detail views.

### Admin Dashboard
- **Catalog Management:** Create/edit/archive products, manage categories, upload/link images, and manage size/color variants + stock levels.
- **Order Management:** View incoming orders, inspect line items and shipping details, and update order/payment statuses (`pending`, `paid`, `processing`, `shipped`, `delivered`, `cancelled`).
- **Low-Stock Visibility:** Quickly spot variants with low or zero inventory.

---

## 3. User Roles

| Role | Capabilities |
| --- | --- |
| **Guest** | Browse catalog, manage local/session cart, place guest orders, look up order status by order number + email |
| **Customer** | All guest actions + saved addresses, merged persistent cart, full order history |
| **Admin** | Manage categories, products, variants, stock adjustments, and customer orders |

---

## 4. Planned Repository Structure

```text
Ecommerce-ClothingLine/
├── README.md
├── docs/
│   ├── 01-project-overview.md
│   ├── 02-database-schema.md
│   ├── 03-system-flow.md
│   └── 04-build-roadmap.md
├── database/                  # (Next step)
│   ├── schema.sql             # DDL: tables, keys, indexes
│   └── seed.sql               # Sample categories, clothing products, variants, admin user
├── backend/                   # PHP REST API
│   ├── public/                # Entry point (index.php) & static uploads
│   ├── config/                # DB connection & environment config
│   └── src/                   # Controllers, models/repositories, middleware, helpers
└── frontend/                  # React.js SPA
    ├── public/
    └── src/                   # Pages, components, context/hooks, API client
```
