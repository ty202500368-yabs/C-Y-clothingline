<?php

declare(strict_types=1);

namespace App\Security;

use App\Http\Request;
use App\Http\Response;
use PDO;

final class AuthMiddleware
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly string $jwtSecret
    ) {
    }

    /**
     * Returns authenticated user row or null if unauthenticated / invalid token.
     *
     * @return array<string, mixed>|null
     */
    public function optionalUser(Request $request): ?array
    {
        $token = $request->bearerToken();
        if ($token === null) {
            return null;
        }

        $claims = Jwt::decode($token, $this->jwtSecret);
        if ($claims === null || !isset($claims['sub']) || ($claims['typ'] ?? 'access') !== 'access') {
            return null;
        }

        $stmt = $this->pdo->prepare(
            'SELECT id, name, email, phone, avatar_url, auth_provider, email_verified_at, role, created_at FROM users WHERE id = :id LIMIT 1'
        );
        $stmt->execute(['id' => (int) $claims['sub']]);
        $user = $stmt->fetch();

        return $user !== false ? $user : null;
    }

    /**
     * @return array<string, mixed>
     */
    public function requireUser(Request $request): array
    {
        $user = $this->optionalUser($request);
        if ($user === null) {
            Response::error('Authentication required.', 401);
        }
        return $user;
    }

    /**
     * @return array<string, mixed>
     */
    public function requireAdmin(Request $request): array
    {
        $user = $this->requireUser($request);
        if (($user['role'] ?? '') !== 'admin') {
            Response::error('Admin access required.', 403);
        }
        return $user;
    }
}
