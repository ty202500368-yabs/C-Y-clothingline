# Changelog

All notable changes to **C&Y ClothingLine** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Admin-Configurable Homepage Hero Banner:**
  - Added `store_settings` table in `database/schema.sql` (with automatic initialization in `StoreSettingsService`).
  - Added public `GET /api/storefront/hero` endpoint and admin `GET`, `POST`, and `DELETE /api/admin/hero-banner` endpoints for uploading (JPG, PNG, WebP up to 5 MB) or resetting the homepage hero banner.
  - Added a **Hero Banner Image** management panel with live preview and reset-to-default action in `/admin` (`AdminOverviewPage`).
  - Updated the homepage `.hero-visual` section (`HomePage`) to render the active custom hero banner image when configured, falling back to the default `C&Y` studio monogram when unset or unavailable.

### Changed
- Extracted shared image validation and upload URL resolution helpers into `frontend/src/utils/media.js` and `backend/src/Services/ImageUploadService.php` for product photos and hero banners.

### Removed
- Removed hardcoded demo customer credentials (`alex@example.com`) from the customer login screen (`AccountPage`).
- Removed hardcoded seeded admin credentials (`admin@clothingline.local`) from the `/admin` restricted-access notice (`AdminLayout`).

---

## [0.1.0] - Initial Platform Baseline

### Added
- **Storefront:** Responsive catalog with category filtering, size/color filters, search, price sorting, and product detail pages with interactive swatches, size selectors, and live stock status.
- **Cart & Checkout:** UUID-based guest cart (`X-Guest-Token`) with automatic merge on sign-in/registration, atomic checkout with `SELECT ... FOR UPDATE` stock locking, `inventory_movements` audit trail, guest/customer order tracking, and cancellation stock restoration.
- **Authentication:** Local email/password accounts, Google Sign-In verification, and email verification / OTP flow.
- **Admin Console (`/admin`):** Revenue and order KPIs, low-stock SKU alerts with `+10` quick restock, garment and SKU variant CRUD, product photo uploads, and order fulfillment status updates.
