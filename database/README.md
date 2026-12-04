# Database Setup (MySQL / MariaDB)

This folder contains the database schema and sample clothing-line seed data.

## Files
- `schema.sql` — Creates the `ecommerce_clothing_line` database and all 11 tables (`InnoDB`, `utf8mb4`).
- `seed.sql` — Inserts sample categories, 5 clothing products, 20 size/color SKU variants, product images, initial inventory audit rows, and demo admin/customer accounts.

## How to Run (MySQL CLI)

From the project root (`Ecommerce-ClothingLine/`):

```powershell
mysql -h 127.0.0.1 -u root -p < database/schema.sql
mysql -h 127.0.0.1 -u root -p < database/seed.sql
```

*(Enter your MySQL `root` password when prompted.)*

## How to Verify

```sql
USE ecommerce_clothing_line;
SHOW TABLES;
SELECT p.name, v.sku, v.size, v.color_name, v.stock_qty
FROM products p
JOIN product_variants v ON v.product_id = p.id
ORDER BY p.id, v.id;
```

## Demo Accounts (from `seed.sql`)
- **Admin:** `admin@clothingline.local` / `Admin123!`
- **Customer:** `alex@example.com` / `Customer123!`
