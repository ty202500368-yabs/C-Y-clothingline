<?php

declare(strict_types=1);

namespace App\Security;

use App\Http\ApiException;

final class GoogleTokenVerifier
{
    private const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
    private const CACHE_TTL_SECONDS = 3600;

    public function __construct(
        private readonly string $clientId,
        private readonly string $cachePath
    ) {
    }

    /**
     * Verifies a Google Identity Services ID token and returns normalized claims.
     *
     * @return array{sub: string, email: string, name: string, picture: string|null}
     */
    public function verify(string $idToken): array
    {
        if ($this->clientId === '') {
            throw new ApiException('Google OAuth is not configured on the server.', 503);
        }

        $parts = explode('.', trim($idToken));
        if (count($parts) !== 3) {
            throw new ApiException('Invalid Google ID token format.', 401);
        }

        [$headerB64, $payloadB64, $sigB64] = $parts;
        $header = json_decode((string) self::base64UrlDecode($headerB64), true);
        $claims = json_decode((string) self::base64UrlDecode($payloadB64), true);
        $signature = self::base64UrlDecode($sigB64);

        if (!is_array($header) || !is_array($claims) || $signature === null) {
            throw new ApiException('Malformed Google ID token.', 401);
        }

        if (($header['alg'] ?? '') !== 'RS256' || empty($header['kid'])) {
            throw new ApiException('Unsupported Google token algorithm.', 401);
        }

        $jwk = $this->findJwk((string) $header['kid']);
        $pem = self::jwkToPem($jwk);

        $verified = openssl_verify($headerB64 . '.' . $payloadB64, $signature, $pem, OPENSSL_ALGO_SHA256);
        if ($verified !== 1) {
            throw new ApiException('Google token signature verification failed.', 401);
        }

        return $this->validateClaims($claims);
    }

    /**
     * Validates decoded Google ID token claims (also reusable in tests).
     *
     * @return array{sub: string, email: string, name: string, picture: string|null}
     */
    public function validateClaims(array $claims): array
    {
        $iss = (string) ($claims['iss'] ?? '');
        if (!in_array($iss, ['accounts.google.com', 'https://accounts.google.com'], true)) {
            throw new ApiException('Invalid Google token issuer.', 401);
        }

        if ((string) ($claims['aud'] ?? '') !== $this->clientId) {
            throw new ApiException('Google token audience mismatch.', 401);
        }

        if ((int) ($claims['exp'] ?? 0) <= time()) {
            throw new ApiException('Google token has expired. Please try again.', 401);
        }

        $emailVerified = $claims['email_verified'] ?? false;
        if ($emailVerified !== true && $emailVerified !== 'true') {
            throw new ApiException('Your Google email address is not verified.', 401);
        }

        $sub = trim((string) ($claims['sub'] ?? ''));
        $email = strtolower(trim((string) ($claims['email'] ?? '')));
        if ($sub === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new ApiException('Google token missing required user identity.', 401);
        }

        $name = trim((string) ($claims['name'] ?? ''));
        if ($name === '') {
            $name = strstr($email, '@', true) ?: 'Shopper';
        }

        $picture = isset($claims['picture']) && is_string($claims['picture']) ? trim($claims['picture']) : null;

        return [
            'sub' => $sub,
            'email' => $email,
            'name' => $name,
            'picture' => $picture !== '' ? $picture : null,
        ];
    }

    /**
     * Converts an RSA JWK (n, e) to a PEM-encoded X.509 SubjectPublicKeyInfo key.
     */
    public static function jwkToPem(array $jwk): string
    {
        $modulus = self::base64UrlDecode((string) ($jwk['n'] ?? ''));
        $exponent = self::base64UrlDecode((string) ($jwk['e'] ?? ''));
        if ($modulus === null || $exponent === null) {
            throw new ApiException('Invalid Google signing key.', 502);
        }

        $modulus = ltrim($modulus, "\x00");
        if (ord($modulus[0]) > 0x7f) {
            $modulus = "\x00" . $modulus;
        }

        $exponent = ltrim($exponent, "\x00");
        if (ord($exponent[0]) > 0x7f) {
            $exponent = "\x00" . $exponent;
        }

        $rsaPubKey = self::asn1Sequence(
            self::asn1Integer($modulus) . self::asn1Integer($exponent)
        );

        // rsaEncryption OID 1.2.840.113549.1.1.1 + NULL
        $algId = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00";
        $bitString = "\x03" . self::asn1Length(strlen($rsaPubKey) + 1) . "\x00" . $rsaPubKey;
        $spki = self::asn1Sequence($algId . $bitString);

        return "-----BEGIN PUBLIC KEY-----\n"
            . chunk_split(base64_encode($spki), 64, "\n")
            . "-----END PUBLIC KEY-----\n";
    }

    /**
     * @return array<string, mixed>
     */
    private function findJwk(string $kid): array
    {
        $keys = $this->loadJwks(false);
        foreach ($keys as $key) {
            if (($key['kid'] ?? '') === $kid) {
                return $key;
            }
        }

        // Key may have rotated; force refresh once
        $keys = $this->loadJwks(true);
        foreach ($keys as $key) {
            if (($key['kid'] ?? '') === $kid) {
                return $key;
            }
        }

        throw new ApiException('Unable to match Google signing key.', 401);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function loadJwks(bool $forceRefresh): array
    {
        if (
            !$forceRefresh &&
            is_file($this->cachePath) &&
            (time() - (int) filemtime($this->cachePath)) < self::CACHE_TTL_SECONDS
        ) {
            $cached = json_decode((string) file_get_contents($this->cachePath), true);
            if (is_array($cached['keys'] ?? null)) {
                return $cached['keys'];
            }
        }

        $ch = curl_init(self::JWKS_URL);
        if ($ch === false) {
            throw new ApiException('Failed to initialize HTTP client for Google auth.', 502);
        }
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_FAILONERROR => true,
        ]);
        $raw = curl_exec($ch);
        $err = curl_error($ch);

        if (!is_string($raw) || $raw === '') {
            throw new ApiException('Could not fetch Google public keys: ' . $err, 502);
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded['keys'] ?? null)) {
            throw new ApiException('Invalid Google JWKS response.', 502);
        }

        $dir = dirname($this->cachePath);
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        @file_put_contents($this->cachePath, $raw);

        return $decoded['keys'];
    }

    private static function asn1Length(int $len): string
    {
        if ($len < 128) {
            return chr($len);
        }
        $bytes = ltrim(pack('N', $len), "\x00");
        return chr(0x80 | strlen($bytes)) . $bytes;
    }

    private static function asn1Sequence(string $content): string
    {
        return "\x30" . self::asn1Length(strlen($content)) . $content;
    }

    private static function asn1Integer(string $bytes): string
    {
        return "\x02" . self::asn1Length(strlen($bytes)) . $bytes;
    }

    private static function base64UrlDecode(string $data): ?string
    {
        $remainder = strlen($data) % 4;
        if ($remainder > 0) {
            $data .= str_repeat('=', 4 - $remainder);
        }
        $decoded = base64_decode(strtr($data, '-_', '+/'), true);
        return $decoded !== false ? $decoded : null;
    }
}
