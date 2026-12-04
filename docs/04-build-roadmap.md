# Step-by-Step Build Roadmap

This roadmap follows a **database-first, flow-second** approach so every feature rests on clean relational data and verified business rules.

---

## Phase 1: Database Setup (Next Up)
1. Create `database/schema.sql` with all 11 MySQL tables (`InnoDB`, `utf8mb4`), foreign keys, unique SKU/variant constraints, and indexes.
2. Create `database/seed.sql` with realistic clothing-line data:
   - Categories (`Tops`, `Hoodies`, `Bottoms`, `Outerwear`, `Accessories`)
   - Sample garments with multiple colors & sizes (`S`, `M`, `L`, `XL`) and realistic stock counts
   - Sample admin and customer test accounts
3. Run and verify the schema and seed data locally in MySQL / MariaDB (e.g., via XAMPP, Laragon, Docker, or local MySQL CLI).

---

## Phase 2: PHP REST API & Core System Flows
1. **Project Bootstrap (`backend/`):**
   - Environment/DB config (`PDO` with `ATTR_ERRMODE => ERRMODE_EXCEPTION`, `ATTR_EMULATE_PREPARES => false`).
   - JSON response helper, CORS middleware, and lightweight router.
2. **Auth & Guest Cart Continuity:**
   - `register`, `login`, `me`, password hashing, token issuance.
   - `X-Guest-Token` cart creation and automatic merge on login.
3. **Catalog & Variant Endpoints:**
   - Category list, filtered product list, product detail with variants and images.
4. **Atomic Checkout & Order Lifecycle:**
   - Transactional checkout with `SELECT ... FOR UPDATE`, server-side pricing, order snapshots, stock deduction, and `inventory_movements` logging.
   - Order lookup (customer + guest) and cancellation restock flow.
5. **Admin APIs:**
   - Product/variant CRUD, stock restocking, and order status updates.

---

## Phase 3: React.js Storefront
1. Bootstrap React app (`frontend/`) with routing and API client (attaching `Authorization` and `X-Guest-Token` headers automatically).
2. Build core pages:
   - **Home & Shop:** Category tabs, size/color filters, product cards.
   - **Product Detail:** Interactive color swatches, size selector with live stock indicator, image gallery.
   - **Cart Drawer / Page:** Quantity controls, stock cap feedback, subtotal.
   - **Checkout Page:** Guest email or saved customer address, shipping form, order confirmation screen.
   - **Account & Order Tracking:** Login/Register, saved addresses, order history, guest order lookup.

---

## Phase 4: React.js Admin Dashboard
1. Protected `/admin` routes checking `role === 'admin'`.
2. **Products & Variants Manager:** Create garments, add size/color SKUs, update stock quantities, view low-stock alerts.
3. **Orders Manager:** Filter by status, view line items & shipping details, update status (`processing` -> `shipped` with tracking number -> `delivered`).

---

## Phase 5: Verification & Polish
- Test concurrent/edge-case checkout (out-of-stock guard, invalid quantities, order cancellation restock).
- Verify role guards (customers cannot call `/api/admin/*` or read other users' orders).
- Add image upload handling or cloud media URLs and deployment configuration.
