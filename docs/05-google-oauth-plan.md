# Google OAuth (Sign Up & Sign In) Plan — C&Y ClothingLine

## 1. Recommended Architecture: Google Identity Services (GIS) ID Token Flow
Because the frontend is a **React SPA** and the backend is a stateless **PHP JWT REST API**, the cleanest and safest integration is **Google Identity Services (ID Token / One-Tap & Sign-In Button)** verified server-side by PHP:

- **No page redirects:** Users sign up or sign in inside a popup directly on `/account` or `/checkout` without losing SPA state.
- **Guest cart preservation:** `X-Guest-Token` is sent with `POST /api/auth/google`, so guest bag items automatically merge into the user's cart.
- **Zero PHP Composer dependencies:** PHP 8.5 already has `openssl` and `curl` enabled to verify Google's RS256 ID token against Google's JWKS (`https://www.googleapis.com/oauth2/v3/certs`).

---

## 2. Authentication Sequence Flow

```mermaid
sequenceDiagram
    participant U as Shopper Browser (React)
    participant G as Google Identity Services
    participant API as PHP API (/api/auth/google)
    participant DB as MySQL

    U->>G: Clicks "Continue with Google"
    G-->>U: Returns signed Google ID Token (JWT credential)
    U->>API: POST /api/auth/google { credential } + X-Guest-Token
    API->>G: Fetch/cache Google JWKS public keys
    API->>API: Verify RS256 signature, exp, iss, aud == GOOGLE_CLIENT_ID, email_verified == true
    API->>DB: Lookup users by google_id OR email
    alt New user (Sign Up)
        API->>DB: INSERT users (name, email, google_id, avatar_url, password_hash=NULL, role='customer')
    else Existing email user (Account Link)
        API->>DB: UPDATE users SET google_id, avatar_url WHERE id = ?
    else Returning Google user (Sign In)
        API->>DB: Use existing user row
    end
    API->>DB: Merge X-Guest-Token cart into user's cart
    API-->>U: 200 OK { token (App JWT), user, cart }
```

---

## 3. Database Migration Plan (`users` table)
Currently `users.password_hash` is `NOT NULL` and there is no `google_id` column. We will add:
1. Make `password_hash` nullable (`VARCHAR(255) NULL`) for Google-only accounts.
2. Add `google_id VARCHAR(64) NULL` with `UNIQUE KEY uq_users_google_id (google_id)`.
3. Add `avatar_url VARCHAR(500) NULL`.
4. Add `auth_provider ENUM('local', 'google') NOT NULL DEFAULT 'local'` (or allow both local password + linked Google).

Migration SQL (safe for an existing database, plus updating `database/schema.sql`):
```sql
ALTER TABLE users
    MODIFY COLUMN password_hash VARCHAR(255) NULL,
    ADD COLUMN google_id VARCHAR(64) NULL AFTER email,
    ADD COLUMN avatar_url VARCHAR(500) NULL AFTER phone,
    ADD COLUMN auth_provider ENUM('local', 'google') NOT NULL DEFAULT 'local' AFTER avatar_url,
    ADD UNIQUE KEY uq_users_google_id (google_id);
```

---

## 4. Security & Edge Cases
1. **Strict Token Verification (Server-Side):**
   - Never trust `email` or `sub` sent directly from React—only accept the signed `credential` JWT and verify:
     - Signature matches Google's JWKS (`RS256` via `openssl_verify`)
     - `aud` === `GOOGLE_CLIENT_ID` (prevents tokens from other Google apps being replayed)
     - `iss` is `https://accounts.google.com` or `accounts.google.com`
     - `exp` is in the future
     - `email_verified === true` (prevents unverified-email account takeover)
2. **Email/Password Login on Google-Only Account:**
   - In `AuthController::login()`, if `$userRow['password_hash'] === null`, return `401` with `"This account uses Google Sign-In. Please continue with Google."` instead of passing `null` to `password_verify()`.
3. **Admin Safety:**
   - New Google sign-ups always default to `role = 'customer'`.
   - If an existing `admin` signs in with Google using the same verified email, they keep their `admin` role after linking `google_id`.

---

## 5. Implementation Checklist (Once Approved)
1. **Google Cloud Console Setup (User action):**
   - Create OAuth 2.0 Web Client ID (`Authorized JavaScript origins`: `http://localhost:5173`, plus production domain).
   - Add `GOOGLE_CLIENT_ID` to `backend/.env` and `VITE_GOOGLE_CLIENT_ID` to `frontend/.env`.
2. **Database:**
   - Update `database/schema.sql` and add `database/migrations/001_add_google_oauth.sql`.
3. **Backend (`backend/`):**
   - Add `GOOGLE_CLIENT_ID` to `config/config.php` & `.env.example`.
   - Create `src/Security/GoogleTokenVerifier.php` (RS256 JWKS verification using `openssl` + `curl` with file cache).
   - Add `googleLogin(Request $request)` to `AuthController.php` and register `POST /api/auth/google` in `public/index.php`.
   - Guard `password_hash === null` in `AuthController::login()`.
4. **Frontend (`frontend/`):**
   - Load Google Identity Services (`https://accounts.google.com/gsi/client`) cleanly in a reusable `<GoogleSignInButton />` component (gracefully hidden if `VITE_GOOGLE_CLIENT_ID` is not set).
   - Place `<GoogleSignInButton />` on `AccountPage.jsx` (Sign In & Create Account) and optionally as a quick sign-in banner on `CheckoutPage.jsx`.
5. **Verification:**
   - Run `php -l` on all PHP files, unit-test `GoogleTokenVerifier` validation rules, and run `vite build`.
