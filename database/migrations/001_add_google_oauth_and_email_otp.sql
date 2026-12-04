-- ============================================================================
-- Migration 001: Add Google OAuth + Email OTP Verification Support
-- Run this if you already imported the initial database/schema.sql.
-- ============================================================================

USE ecommerce_clothing_line;

ALTER TABLE users
    MODIFY COLUMN password_hash VARCHAR(255) NULL,
    ADD COLUMN google_id VARCHAR(64) NULL AFTER email,
    ADD COLUMN avatar_url VARCHAR(500) NULL AFTER phone,
    ADD COLUMN auth_provider ENUM('local', 'google') NOT NULL DEFAULT 'local' AFTER avatar_url,
    ADD COLUMN email_verified_at TIMESTAMP NULL DEFAULT NULL AFTER auth_provider,
    ADD UNIQUE KEY uq_users_google_id (google_id);

-- Mark existing seeded accounts as verified so demo logins work immediately
UPDATE users SET email_verified_at = CURRENT_TIMESTAMP WHERE email_verified_at IS NULL;

CREATE TABLE IF NOT EXISTS email_verification_codes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    email VARCHAR(191) NOT NULL,
    code_hash CHAR(64) NOT NULL,
    purpose ENUM('register', 'login_otp') NOT NULL DEFAULT 'login_otp',
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    expires_at DATETIME NOT NULL,
    consumed_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_evc_user_purpose (user_id, purpose, consumed_at),
    CONSTRAINT fk_evc_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
