# C&Y ClothingLine — React.js Frontend

Minimalist streetwear storefront built with React, React Router, and Vite, connected to the PHP REST API (`backend/`).

## Setup & Development

1. Install dependencies (if not already installed):
   ```powershell
   npm.cmd --prefix frontend install
   ```
2. Ensure the PHP API server is running on `http://127.0.0.1:8000`:
   ```powershell
   php -S 127.0.0.1:8000 -t backend/public
   ```
3. Start the Vite dev server (proxies `/api` to `http://127.0.0.1:8000`):
   ```powershell
   npm.cmd --prefix frontend run dev
   ```
4. Open `http://localhost:5173`.
