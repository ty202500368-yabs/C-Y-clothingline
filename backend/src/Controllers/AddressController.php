<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Security\AuthMiddleware;
use PDO;
use Throwable;

final class AddressController
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly AuthMiddleware $auth
    ) {
    }

    public function index(Request $request): void
    {
        $user = $this->auth->requireUser($request);
        $stmt = $this->pdo->prepare('
            SELECT * FROM addresses
            WHERE user_id = :user_id
            ORDER BY is_default DESC, id DESC
        ');
        $stmt->execute(['user_id' => (int) $user['id']]);

        Response::ok(['addresses' => $stmt->fetchAll()]);
    }

    public function store(Request $request): void
    {
        $user = $this->auth->requireUser($request);
        $userId = (int) $user['id'];
        $body = $request->body;

        $required = [
            'recipient_name' => 'Recipient name',
            'phone' => 'Phone',
            'street_line1' => 'Street address',
            'city' => 'City',
            'state_province' => 'State/Province',
            'postal_code' => 'Postal code',
            'country' => 'Country',
        ];
        $errors = [];
        foreach ($required as $field => $label) {
            if (trim((string) ($body[$field] ?? '')) === '') {
                $errors[$field] = "$label is required.";
            }
        }
        if ($errors !== []) {
            throw new ApiException('Validation failed.', 422, $errors);
        }

        $isDefault = !empty($body['is_default']) ? 1 : 0;

        $this->pdo->beginTransaction();
        try {
            if ($isDefault === 1) {
                $reset = $this->pdo->prepare('UPDATE addresses SET is_default = 0 WHERE user_id = :user_id');
                $reset->execute(['user_id' => $userId]);
            }

            $ins = $this->pdo->prepare('
                INSERT INTO addresses (
                    user_id, label, recipient_name, phone,
                    street_line1, street_line2, city, state_province, postal_code, country, is_default
                ) VALUES (
                    :user_id, :label, :recipient_name, :phone,
                    :street_line1, :street_line2, :city, :state_province, :postal_code, :country, :is_default
                )
            ');
            $ins->execute([
                'user_id' => $userId,
                'label' => trim((string) ($body['label'] ?? '')) ?: null,
                'recipient_name' => trim((string) $body['recipient_name']),
                'phone' => trim((string) $body['phone']),
                'street_line1' => trim((string) $body['street_line1']),
                'street_line2' => trim((string) ($body['street_line2'] ?? '')) ?: null,
                'city' => trim((string) $body['city']),
                'state_province' => trim((string) $body['state_province']),
                'postal_code' => trim((string) $body['postal_code']),
                'country' => trim((string) $body['country']),
                'is_default' => $isDefault,
            ]);
            $id = (int) $this->pdo->lastInsertId();

            $this->pdo->commit();

            $fetch = $this->pdo->prepare('SELECT * FROM addresses WHERE id = :id LIMIT 1');
            $fetch->execute(['id' => $id]);

            Response::created(['address' => $fetch->fetch()], 'Address saved.');
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function destroy(Request $request, array $params): void
    {
        $user = $this->auth->requireUser($request);
        $id = (int) ($params['id'] ?? 0);

        $del = $this->pdo->prepare('DELETE FROM addresses WHERE id = :id AND user_id = :user_id');
        $del->execute(['id' => $id, 'user_id' => (int) $user['id']]);
        if ($del->rowCount() === 0) {
            throw new ApiException('Address not found.', 404);
        }

        Response::ok([], 'Address deleted.');
    }
}
