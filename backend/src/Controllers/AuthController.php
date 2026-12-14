<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Security\AuthMiddleware;
use App\Security\GoogleTokenVerifier;
use App\Security\Jwt;
use App\Services\CartService;
use App\Services\OtpService;
use PDO;

final class AuthController
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly AuthMiddleware $auth,
        private readonly CartService $cartService,
        private readonly GoogleTokenVerifier $googleVerifier,
        private readonly OtpService $otpService,
        private readonly array $jwtConfig,
        private readonly bool $otpOnGoogle = true
    ) {
    }

    public function register(Request $request): void
    {
        $name = trim((string) ($request->body['name'] ?? ''));
        $email = strtolower(trim((string) ($request->body['email'] ?? '')));
        $password = (string) ($request->body['password'] ?? '');
        $phone = trim((string) ($request->body['phone'] ?? ''));

        $errors = [];
        if ($name === '') {
            $errors['name'] = 'Name is required.';
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $errors['email'] = 'Valid email is required.';
        }
        if (strlen($password) < 8) {
            $errors['password'] = 'Password must be at least 8 characters.';
        }
        if ($errors !== []) {
            throw new ApiException('Validation failed.', 422, $errors);
        }

        $existsStmt = $this->pdo->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
        $existsStmt->execute(['email' => $email]);
        if ($existsStmt->fetch() !== false) {
            throw new ApiException('An account with this email already exists.', 409);
        }

        $hash = password_hash($password, PASSWORD_BCRYPT);
        $insert = $this->pdo->prepare("
            INSERT INTO users (name, email, password_hash, phone, auth_provider, email_verified_at, role)
            VALUES (:name, :email, :hash, :phone, 'local', NULL, 'customer')
        ");
        $insert->execute([
            'name' => $name,
            'email' => $email,
            'hash' => $hash,
            'phone' => $phone !== '' ? $phone : null,
        ]);
        $userId = (int) $this->pdo->lastInsertId();

        $otpMeta = $this->otpService->sendCode($userId, $email, $name, 'register');
        $challengeToken = $this->issueChallengeToken($userId, $email, 'register');

        Response::created([
            'requires_verification' => true,
            'challenge_token' => $challengeToken,
            'email' => $email,
            'purpose' => 'register',
            'delivery' => $otpMeta['delivery'],
            'expires_in_seconds' => $otpMeta['expires_in_seconds'],
        ], 'Verification code sent to your email.');
    }

    public function login(Request $request): void
    {
        $email = strtolower(trim((string) ($request->body['email'] ?? '')));
        $password = (string) ($request->body['password'] ?? '');

        if ($email === '' || $password === '') {
            throw new ApiException('Email and password are required.', 422);
        }

        $stmt = $this->pdo->prepare('
            SELECT id, name, email, password_hash, phone, avatar_url, auth_provider, email_verified_at, role, created_at
            FROM users
            WHERE email = :email
            LIMIT 1
        ');
        $stmt->execute(['email' => $email]);
        $userRow = $stmt->fetch();

        if ($userRow === false) {
            throw new ApiException('Invalid email or password.', 401);
        }

        if ($userRow['password_hash'] === null) {
            throw new ApiException('This account uses Google Sign-In. Please continue with Google.', 401);
        }

        if (!password_verify($password, (string) $userRow['password_hash'])) {
            throw new ApiException('Invalid email or password.', 401);
        }

        $userId = (int) $userRow['id'];
        if ($userRow['email_verified_at'] === null) {
            $otpMeta = $this->otpService->sendCode($userId, $email, (string) $userRow['name'], 'register', true);
            Response::ok([
                'requires_verification' => true,
                'challenge_token' => $this->issueChallengeToken($userId, $email, 'register'),
                'email' => $email,
                'purpose' => 'register',
                'delivery' => $otpMeta['delivery'],
                'expires_in_seconds' => $otpMeta['expires_in_seconds'],
            ], 'Email verification required. Check your inbox for the active code.');
        }

        $this->completeAuthenticatedResponse($userId, $request->guestToken(), 'Signed in successfully.');
    }

    public function googleLogin(Request $request): void
    {
        $credential = trim((string) ($request->body['credential'] ?? ''));
        if ($credential === '') {
            throw new ApiException('Google credential token is required.', 422);
        }

        $googleUser = $this->googleVerifier->verify($credential);

        $stmt = $this->pdo->prepare('
            SELECT id, name, email, google_id, avatar_url, email_verified_at
            FROM users
            WHERE google_id = :google_id OR email = :email
            LIMIT 1
        ');
        $stmt->execute([
            'google_id' => $googleUser['sub'],
            'email' => $googleUser['email'],
        ]);
        $existing = $stmt->fetch();

        if ($existing === false) {
            $insert = $this->pdo->prepare("
                INSERT INTO users (name, email, google_id, password_hash, avatar_url, auth_provider, email_verified_at, role)
                VALUES (:name, :email, :google_id, NULL, :avatar_url, 'google', NOW(), 'customer')
            ");
            $insert->execute([
                'name' => $googleUser['name'],
                'email' => $googleUser['email'],
                'google_id' => $googleUser['sub'],
                'avatar_url' => $googleUser['picture'],
            ]);
            $userId = (int) $this->pdo->lastInsertId();
            $userName = $googleUser['name'];
        } else {
            $userId = (int) $existing['id'];
            $userName = (string) $existing['name'];

            $upd = $this->pdo->prepare('
                UPDATE users
                SET google_id = COALESCE(google_id, :google_id),
                    avatar_url = COALESCE(avatar_url, :avatar_url),
                    email_verified_at = COALESCE(email_verified_at, NOW())
                WHERE id = :id
            ');
            $upd->execute([
                'google_id' => $googleUser['sub'],
                'avatar_url' => $googleUser['picture'],
                'id' => $userId,
            ]);
        }

        if ($this->otpOnGoogle) {
            $otpMeta = $this->otpService->sendCode($userId, $googleUser['email'], $userName, 'login_otp', true);
            Response::ok([
                'requires_verification' => true,
                'challenge_token' => $this->issueChallengeToken($userId, $googleUser['email'], 'login_otp'),
                'email' => $googleUser['email'],
                'purpose' => 'login_otp',
                'delivery' => $otpMeta['delivery'],
                'expires_in_seconds' => $otpMeta['expires_in_seconds'],
            ], 'Authentication code sent to your Gmail.');
        }

        $this->completeAuthenticatedResponse($userId, $request->guestToken(), 'Signed in with Google.');
    }

    public function verifyCode(Request $request): void
    {
        $challengeToken = trim((string) ($request->body['challenge_token'] ?? ''));
        $code = (string) ($request->body['code'] ?? '');

        $claims = $this->decodeChallengeToken($challengeToken);
        $userId = (int) $claims['sub'];
        $purpose = (string) $claims['purpose'];

        $this->otpService->verifyCode($userId, $purpose, $code);

        $markVerified = $this->pdo->prepare(
            'UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = :id'
        );
        $markVerified->execute(['id' => $userId]);

        $this->completeAuthenticatedResponse($userId, $request->guestToken(), 'Email verified and signed in.');
    }

    public function resendCode(Request $request): void
    {
        $challengeToken = trim((string) ($request->body['challenge_token'] ?? ''));
        $claims = $this->decodeChallengeToken($challengeToken, ['register', 'login_otp', 'password_reset']);

        $userId = (int) $claims['sub'];
        $purpose = (string) $claims['purpose'];

        $user = $this->fetchSafeUser($userId);
        $otpMeta = $this->otpService->sendCode($userId, (string) $user['email'], (string) $user['name'], $purpose);

        Response::ok([
            'delivery' => $otpMeta['delivery'],
            'expires_in_seconds' => $otpMeta['expires_in_seconds'],
        ], 'A new authentication code was sent to your email.');
    }

    public function forgotPassword(Request $request): void
    {
        $email = strtolower(trim((string) ($request->body['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new ApiException('Please enter a valid email address.', 422, [
                'email' => 'Valid email is required.',
            ]);
        }

        $stmt = $this->pdo->prepare('
            SELECT id, name, email
            FROM users
            WHERE email = :email
            LIMIT 1
        ');
        $stmt->execute(['email' => $email]);
        $userRow = $stmt->fetch();

        if ($userRow === false) {
            throw new ApiException('No account found with that email address.', 404);
        }

        $userId = (int) $userRow['id'];
        $otpMeta = $this->otpService->sendCode(
            $userId,
            (string) $userRow['email'],
            (string) $userRow['name'],
            'password_reset',
            true
        );

        Response::ok([
            'challenge_token' => $this->issueChallengeToken($userId, (string) $userRow['email'], 'password_reset'),
            'email' => (string) $userRow['email'],
            'purpose' => 'password_reset',
            'delivery' => $otpMeta['delivery'],
            'expires_in_seconds' => $otpMeta['expires_in_seconds'],
        ], 'Password reset code sent to your email.');
    }

    public function resetPassword(Request $request): void
    {
        $challengeToken = trim((string) ($request->body['challenge_token'] ?? ''));
        $code = (string) ($request->body['code'] ?? '');
        $password = (string) ($request->body['password'] ?? '');
        $hasConfirmation = array_key_exists('password_confirmation', $request->body);
        $passwordConfirmation = (string) ($request->body['password_confirmation'] ?? '');

        $claims = $this->decodeChallengeToken($challengeToken, ['password_reset']);
        $userId = (int) $claims['sub'];

        $errors = [];
        if (strlen($password) < 8) {
            $errors['password'] = 'New password must be at least 8 characters.';
        }
        if ($hasConfirmation && $password !== $passwordConfirmation) {
            $errors['password_confirmation'] = 'Passwords do not match.';
        }
        if ($errors !== []) {
            throw new ApiException(reset($errors), 422, $errors);
        }

        $this->otpService->verifyCode($userId, 'password_reset', $code);

        $hash = password_hash($password, PASSWORD_BCRYPT);
        $upd = $this->pdo->prepare('
            UPDATE users
            SET password_hash = :hash,
                email_verified_at = COALESCE(email_verified_at, NOW())
            WHERE id = :id
        ');
        $upd->execute([
            'hash' => $hash,
            'id' => $userId,
        ]);

        Response::ok([
            'reset' => true,
        ], 'Password reset successfully. You can now sign in with your new password.');
    }

    public function me(Request $request): void
    {
        $user = $this->auth->requireUser($request);
        Response::ok(['user' => $user]);
    }

    private function completeAuthenticatedResponse(int $userId, ?string $guestToken, string $message): never
    {
        $this->cartService->mergeGuestCartToUser($userId, $guestToken);
        $user = $this->fetchSafeUser($userId);
        $token = $this->issueAccessToken($user);

        Response::ok([
            'requires_verification' => false,
            'token' => $token,
            'user' => $user,
            'cart' => $this->cartService->getCartPayload($userId, null),
        ], $message);
    }

    /**
     * @return array<string, mixed>
     */
    private function fetchSafeUser(int $userId): array
    {
        $stmt = $this->pdo->prepare('
            SELECT id, name, email, phone, avatar_url, auth_provider, email_verified_at, role, created_at
            FROM users
            WHERE id = :id
            LIMIT 1
        ');
        $stmt->execute(['id' => $userId]);
        $user = $stmt->fetch();
        if ($user === false) {
            throw new ApiException('User not found.', 404);
        }
        return $user;
    }

    private function issueAccessToken(array $user): string
    {
        return Jwt::encode(
            [
                'typ' => 'access',
                'sub' => (int) $user['id'],
                'role' => $user['role'],
                'email' => $user['email'],
            ],
            (string) $this->jwtConfig['secret'],
            (int) $this->jwtConfig['ttl']
        );
    }

    private function issueChallengeToken(int $userId, string $email, string $purpose): string
    {
        return Jwt::encode(
            [
                'typ' => 'otp_challenge',
                'sub' => $userId,
                'email' => $email,
                'purpose' => $purpose,
            ],
            (string) $this->jwtConfig['secret'],
            600
        );
    }

    /**
     * @param array<int, string> $allowedPurposes
     * @return array<string, mixed>
     */
    private function decodeChallengeToken(
        string $challengeToken,
        array $allowedPurposes = ['register', 'login_otp']
    ): array {
        if ($challengeToken === '') {
            throw new ApiException('Verification session token is required.', 422);
        }

        $claims = Jwt::decode($challengeToken, (string) $this->jwtConfig['secret']);
        if (
            $claims === null ||
            ($claims['typ'] ?? '') !== 'otp_challenge' ||
            empty($claims['sub']) ||
            !in_array((string) ($claims['purpose'] ?? ''), $allowedPurposes, true)
        ) {
            throw new ApiException('Verification session expired or invalid. Please try again.', 401);
        }

        return $claims;
    }
}
