-- ============================================================================
-- Migration 002: Add Password Reset OTP Purpose
-- Run this on existing databases (local XAMPP & TiDB Cloud).
-- ============================================================================

USE ecommerce_clothing_line;

ALTER TABLE email_verification_codes
    MODIFY COLUMN purpose ENUM('register', 'login_otp', 'password_reset') NOT NULL DEFAULT 'login_otp';
