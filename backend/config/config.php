<?php

declare(strict_types=1);

/**
 * Loads key=value pairs from backend/.env into $_ENV (without overwriting real env vars).
 */
function loadEnvFile(string $envPath): void
{
    if (!is_file($envPath)) {
        return;
    }

    $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return;
    }

    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }

        $eqPos = strpos($trimmed, '=');
        if ($eqPos === false) {
            continue;
        }

        $key = trim(substr($trimmed, 0, $eqPos));
        $val = trim(substr($trimmed, $eqPos + 1));

        if (
            (str_starts_with($val, '"') && str_ends_with($val, '"')) ||
            (str_starts_with($val, "'") && str_ends_with($val, "'"))
        ) {
            $val = substr($val, 1, -1);
        }

        if (!array_key_exists($key, $_ENV) && getenv($key) === false) {
            $_ENV[$key] = $val;
        }
    }
}

function envValue(string $key, string $default = ''): string
{
    $val = $_ENV[$key] ?? getenv($key);
    if ($val === false || $val === null || $val === '') {
        return $default;
    }
    return (string) $val;
}

loadEnvFile(dirname(__DIR__) . '/.env');

return [
    'db' => [
        'host' => envValue('DB_HOST', '127.0.0.1'),
        'port' => envValue('DB_PORT', '3306'),
        'name' => envValue('DB_NAME', 'ecommerce_clothing_line'),
        'user' => envValue('DB_USER', 'root'),
        'pass' => envValue('DB_PASS', ''),
        'charset' => 'utf8mb4',
        'ssl_mode' => strtolower(envValue('DB_SSL_MODE', '')),
        'ssl_ca' => envValue('DB_SSL_CA', ''),
        'ssl_ca_pem' => envValue('DB_SSL_CA_PEM', ''),
        'ssl_verify' => filter_var(envValue('DB_SSL_VERIFY', 'true'), FILTER_VALIDATE_BOOLEAN),
    ],
    'jwt' => [
        'secret' => envValue('JWT_SECRET', 'dev-change-this-secret-key-in-production'),
        'ttl' => (int) envValue('JWT_TTL_SECONDS', '604800'),
    ],
    'google' => [
        'client_id' => envValue('GOOGLE_CLIENT_ID', ''),
        'otp_on_google' => filter_var(envValue('EMAIL_OTP_ON_GOOGLE', 'true'), FILTER_VALIDATE_BOOLEAN),
    ],
    'mail' => [
        'host' => envValue('MAIL_HOST', 'smtp.gmail.com'),
        'port' => (int) envValue('MAIL_PORT', '465'),
        'encryption' => envValue('MAIL_ENCRYPTION', 'ssl'),
        'username' => envValue('MAIL_USERNAME', ''),
        'password' => envValue('MAIL_PASSWORD', ''),
        'from_name' => envValue('MAIL_FROM_NAME', 'C&Y ClothingLine'),
    ],
    'cors' => [
        'origin' => envValue('CORS_ORIGIN', '*'),
    ],
    'shipping' => [
        'flat_rate' => (float) envValue('SHIPPING_FLAT_RATE', '150.00'),
        'free_threshold' => (float) envValue('FREE_SHIPPING_THRESHOLD', '3000.00'),
    ],
    'debug' => filter_var(envValue('APP_DEBUG', 'true'), FILTER_VALIDATE_BOOLEAN),
];
