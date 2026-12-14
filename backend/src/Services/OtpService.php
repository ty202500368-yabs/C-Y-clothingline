<?php

declare(strict_types=1);

namespace App\Services;

use App\Http\ApiException;
use PDO;

final class OtpService
{
    private const EXPIRY_MINUTES = 10;
    private const MAX_ATTEMPTS = 5;
    private const RESEND_COOLDOWN_SECONDS = 30;

    public function __construct(
        private readonly PDO $pdo,
        private readonly Mailer $mailer,
        private readonly string $hmacSecret
    ) {
    }

    /**
     * Generates a 6-digit code, persists its hash, and emails it to the user's address.
     *
     * @return array{delivery: 'smtp'|'log'|'existing', expires_in_seconds: int}
     */
    public function sendCode(
        int $userId,
        string $email,
        string $userName,
        string $purpose,
        bool $reuseIfRecent = false
    ): array {
        $recentStmt = $this->pdo->prepare('
            SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) AS age_seconds,
                   TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS remaining_seconds
            FROM email_verification_codes
            WHERE user_id = :user_id AND purpose = :purpose AND consumed_at IS NULL AND expires_at > NOW()
            ORDER BY id DESC
            LIMIT 1
        ');
        $recentStmt->execute(['user_id' => $userId, 'purpose' => $purpose]);
        $recent = $recentStmt->fetch();
        if ($recent !== false && (int) $recent['age_seconds'] < self::RESEND_COOLDOWN_SECONDS) {
            if ($reuseIfRecent) {
                return [
                    'delivery' => 'existing',
                    'expires_in_seconds' => max(1, (int) $recent['remaining_seconds']),
                ];
            }
            $wait = self::RESEND_COOLDOWN_SECONDS - (int) $recent['age_seconds'];
            throw new ApiException("Please wait {$wait}s before requesting another code.", 429);
        }

        // Invalidate previous unconsumed codes for this user + purpose
        $invalidate = $this->pdo->prepare('
            UPDATE email_verification_codes
            SET consumed_at = NOW()
            WHERE user_id = :user_id AND purpose = :purpose AND consumed_at IS NULL
        ');
        $invalidate->execute(['user_id' => $userId, 'purpose' => $purpose]);

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $codeHash = $this->hashCode($code);

        $insert = $this->pdo->prepare('
            INSERT INTO email_verification_codes (user_id, email, code_hash, purpose, expires_at)
            VALUES (:user_id, :email, :code_hash, :purpose, DATE_ADD(NOW(), INTERVAL :ttl MINUTE))
        ');
        $insert->bindValue(':user_id', $userId, PDO::PARAM_INT);
        $insert->bindValue(':email', $email);
        $insert->bindValue(':code_hash', $codeHash);
        $insert->bindValue(':purpose', $purpose);
        $insert->bindValue(':ttl', self::EXPIRY_MINUTES, PDO::PARAM_INT);
        $insert->execute();

        $subject = $purpose === 'password_reset'
            ? 'Reset Your C&Y ClothingLine Password — Code: ' . $code
            : 'Your C&Y ClothingLine Verification Code: ' . $code;
        $actionLabel = match ($purpose) {
            'register' => 'complete your registration',
            'password_reset' => 'reset your account password',
            default => 'sign in to your account',
        };
        $body = "Hi {$userName},\n\n"
            . "Use this 6-digit authentication code to {$actionLabel}:\n\n"
            . "    {$code}\n\n"
            . 'This code expires in ' . self::EXPIRY_MINUTES . " minutes.\n"
            . "If you did not request this, you can safely ignore this email.\n\n"
            . "— C&Y ClothingLine";

        $delivery = $this->mailer->send($email, $subject, $body);

        return [
            'delivery' => $delivery,
            'expires_in_seconds' => self::EXPIRY_MINUTES * 60,
        ];
    }

    /**
     * Verifies a 6-digit code and marks it consumed.
     */
    public function verifyCode(int $userId, string $purpose, string $code): void
    {
        $normalized = preg_replace('/\s+/', '', trim($code)) ?? '';
        if (preg_match('/^\d{6}$/', $normalized) !== 1) {
            throw new ApiException('Enter a valid 6-digit verification code.', 422);
        }

        $stmt = $this->pdo->prepare('
            SELECT id, code_hash, attempts, (expires_at < NOW()) AS is_expired
            FROM email_verification_codes
            WHERE user_id = :user_id AND purpose = :purpose AND consumed_at IS NULL
            ORDER BY id DESC
            LIMIT 1
        ');
        $stmt->execute(['user_id' => $userId, 'purpose' => $purpose]);
        $row = $stmt->fetch();

        if ($row === false) {
            throw new ApiException('No active verification code found. Request a new code.', 400);
        }

        if ((int) $row['is_expired'] === 1) {
            throw new ApiException('Verification code expired. Please request a new code.', 401);
        }

        if ((int) $row['attempts'] >= self::MAX_ATTEMPTS) {
            throw new ApiException('Too many incorrect attempts. Please request a new code.', 429);
        }

        $expectedHash = (string) $row['code_hash'];
        if (!hash_equals($expectedHash, $this->hashCode($normalized))) {
            $inc = $this->pdo->prepare(
                'UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = :id'
            );
            $inc->execute(['id' => (int) $row['id']]);
            throw new ApiException('Incorrect verification code.', 401);
        }

        $consume = $this->pdo->prepare(
            'UPDATE email_verification_codes SET consumed_at = NOW() WHERE id = :id'
        );
        $consume->execute(['id' => (int) $row['id']]);
    }

    private function hashCode(string $code): string
    {
        return hash_hmac('sha256', $code, $this->hmacSecret);
    }
}
