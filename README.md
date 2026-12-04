# C&Y ClothingLine — E-Commerce Web App

Minimalist streetwear e-commerce platform built with **React.js (Vite)**, **PHP 8+ REST API (PDO)**, and **MySQL / MariaDB**.

## Features
- **Storefront:** Responsive catalog with category tabs, size/color filters, search, price sorting, and product detail pages with interactive color swatches, size selectors, and live stock availability.
- **Guest & Customer Carts:** UUID-based guest cart (`X-Guest-Token`) that automatically merges into a customer's persistent cart upon sign-in or registration.
- **Atomic Checkout & Order Tracking:** Server-side pricing, MySQL `SELECT ... FOR UPDATE` stock locking, `inventory_movements` audit log, guest/customer order tracking, and cancellation stock restoration.
- **Admin Console (`/admin`):** Revenue & order KPIs, low-stock SKU alerts with quick restocking, garment & SKU CRUD, product photo uploads, and order fulfillment status updates.

---

## Project Structure

```text
Ecommerce-ClothingLine/
├── docs/          # Planning docs, Mermaid ERD, system flows, roadmap
├── database/      # MySQL schema.sql and idempotent seed.sql
├── backend/       # Zero-dependency PHP 8+ REST API
└── frontend/      # React.js + Vite SPA
```

---

## Quick Start

### 1. Database (MySQL / MariaDB)
Import the schema and sample data (via CLI or MySQL Workbench):
```powershell
mysql -h 127.0.0.1 -u root -p < database/schema.sql
mysql -h 127.0.0.1 -u root -p < database/seed.sql
```

### 2. Backend (PHP REST API)
Copy `backend\.env.example` to `backend\.env`, set your MySQL password and a strong `JWT_SECRET`, then start the PHP server:
```powershell
Copy-Item backend\.env.example backend\.env
php -S 127.0.0.1:8000 -t backend/public
```

### 3. Frontend (React.js + Vite)
```powershell
npm.cmd --prefix frontend install
npm.cmd --prefix frontend run dev
```
Open `http://localhost:5173`.

### Demo Accounts (from `database/seed.sql`)
- **Admin:** `admin@clothingline.local` / `Admin123!`
- **Customer:** `alex@example.com` / `Customer123!`

---

## Planning Documentation
1. [Project Overview & MVP Scope](docs/01-project-overview.md)
2. [Database Schema & Mermaid ERD](docs/02-database-schema.md)
3. [System Architecture & Flows](docs/03-system-flow.md)
4. [Step-by-Step Build Roadmap](docs/04-build-roadmap.md)
