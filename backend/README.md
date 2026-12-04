# PHP REST API Backend

Zero-dependency PHP 8+ JSON REST API powered by PDO (`mysql`) and HS256 JWT authentication.

## Setup

1. Copy `.env.example` to `.env` inside `backend/` and set your MySQL credentials (`DB_USER`, `DB_PASS`, `JWT_SECRET`):
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
2. Start the PHP development server from `backend/`:
   ```powershell
   php -S 127.0.0.1:8000 -t backend/public
   ```
3. Verify the API is running and connected to MySQL:
   ```powershell
   curl http://127.0.0.1:8000/api/health
   curl http://127.0.0.1:8000/api/products
   ```

## Notes
- **Guest Carts:** Send `X-Guest-Token: <uuid-v4>` on `/api/cart/*`, `/api/orders/checkout`, and `/api/auth/login` or `/api/auth/register` (automatically merges guest cart into the user's cart).
- **Authenticated Requests:** Send `Authorization: Bearer <jwt_token>`.
- **Shipping Rule (Default):** Flat `₱150.00` shipping, free on orders `₱3,000.00+` (configurable via `SHIPPING_FLAT_RATE` and `FREE_SHIPPING_THRESHOLD` in `.env`).
