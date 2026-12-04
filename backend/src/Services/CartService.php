<?php

declare(strict_types=1);

namespace App\Services;

use App\Http\ApiException;
use PDO;
use Throwable;

final class CartService
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public static function generateUuidV4(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }

    /**
     * Resolves an existing cart or optionally creates one.
     *
     * @return array{cart_id: int|null, guest_token: string|null}
     */
    public function resolveCart(?int $userId, ?string $guestToken, bool $createIfMissing = false): array
    {
        if ($userId !== null) {
            $stmt = $this->pdo->prepare('SELECT id FROM carts WHERE user_id = :user_id LIMIT 1');
            $stmt->execute(['user_id' => $userId]);
            $row = $stmt->fetch();
            if ($row !== false) {
                return ['cart_id' => (int) $row['id'], 'guest_token' => null];
            }

            if (!$createIfMissing) {
                return ['cart_id' => null, 'guest_token' => null];
            }

            $insert = $this->pdo->prepare('INSERT INTO carts (user_id) VALUES (:user_id)');
            $insert->execute(['user_id' => $userId]);
            return ['cart_id' => (int) $this->pdo->lastInsertId(), 'guest_token' => null];
        }

        if ($guestToken !== null) {
            $stmt = $this->pdo->prepare('SELECT id FROM carts WHERE guest_token = :token LIMIT 1');
            $stmt->execute(['token' => $guestToken]);
            $row = $stmt->fetch();
            if ($row !== false) {
                return ['cart_id' => (int) $row['id'], 'guest_token' => $guestToken];
            }
        }

        if (!$createIfMissing) {
            return ['cart_id' => null, 'guest_token' => $guestToken];
        }

        $token = $guestToken ?? self::generateUuidV4();
        $insert = $this->pdo->prepare('INSERT INTO carts (guest_token) VALUES (:token)');
        $insert->execute(['token' => $token]);

        return ['cart_id' => (int) $this->pdo->lastInsertId(), 'guest_token' => $token];
    }

    /**
     * @return array<string, mixed>
     */
    public function getCartPayload(?int $userId, ?string $guestToken): array
    {
        $resolved = $this->resolveCart($userId, $guestToken, false);
        if ($resolved['cart_id'] === null) {
            return [
                'guest_token' => $resolved['guest_token'],
                'items' => [],
                'total_items' => 0,
                'subtotal' => '0.00',
            ];
        }

        $sql = '
            SELECT
                ci.id AS cart_item_id,
                ci.variant_id,
                ci.quantity,
                p.id AS product_id,
                p.name AS product_name,
                p.slug AS product_slug,
                p.status AS product_status,
                pv.sku,
                pv.size,
                pv.color_name,
                pv.color_hex,
                COALESCE(pv.price_override, p.base_price) AS unit_price,
                pv.stock_qty,
                pv.is_active AS variant_active,
                COALESCE(
                    (SELECT pi.image_url FROM product_images pi WHERE pi.variant_id = pv.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1),
                    (SELECT pi2.image_url FROM product_images pi2 WHERE pi2.product_id = p.id ORDER BY pi2.is_primary DESC, pi2.sort_order ASC LIMIT 1)
                ) AS image_url
            FROM cart_items ci
            INNER JOIN product_variants pv ON pv.id = ci.variant_id
            INNER JOIN products p ON p.id = pv.product_id
            WHERE ci.cart_id = :cart_id
            ORDER BY ci.id ASC
        ';
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute(['cart_id' => $resolved['cart_id']]);
        $rows = $stmt->fetchAll();

        $items = [];
        $subtotal = 0.0;
        $totalItems = 0;

        foreach ($rows as $row) {
            $unitPrice = (float) $row['unit_price'];
            $qty = (int) $row['quantity'];
            $lineTotal = round($unitPrice * $qty, 2);
            $stockQty = (int) $row['stock_qty'];
            $available = ($row['product_status'] === 'active') && ((int) $row['variant_active'] === 1) && $stockQty >= $qty;

            $subtotal += $lineTotal;
            $totalItems += $qty;

            $items[] = [
                'id' => (int) $row['cart_item_id'],
                'variant_id' => (int) $row['variant_id'],
                'product_id' => (int) $row['product_id'],
                'product_name' => $row['product_name'],
                'product_slug' => $row['product_slug'],
                'sku' => $row['sku'],
                'size' => $row['size'],
                'color_name' => $row['color_name'],
                'color_hex' => $row['color_hex'],
                'image_url' => $row['image_url'],
                'unit_price' => number_format($unitPrice, 2, '.', ''),
                'quantity' => $qty,
                'line_total' => number_format($lineTotal, 2, '.', ''),
                'stock_qty' => $stockQty,
                'is_available' => $available,
            ];
        }

        return [
            'guest_token' => $resolved['guest_token'],
            'items' => $items,
            'total_items' => $totalItems,
            'subtotal' => number_format($subtotal, 2, '.', ''),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function addItem(?int $userId, ?string $guestToken, int $variantId, int $quantity): array
    {
        if ($variantId <= 0 || $quantity <= 0) {
            throw new ApiException('variant_id and quantity (> 0) are required.', 422);
        }

        $variant = $this->fetchSellableVariant($variantId);
        $resolved = $this->resolveCart($userId, $guestToken, true);
        $cartId = (int) $resolved['cart_id'];

        $existingStmt = $this->pdo->prepare(
            'SELECT id, quantity FROM cart_items WHERE cart_id = :cart_id AND variant_id = :variant_id LIMIT 1'
        );
        $existingStmt->execute(['cart_id' => $cartId, 'variant_id' => $variantId]);
        $existing = $existingStmt->fetch();

        $newQty = $quantity + ($existing !== false ? (int) $existing['quantity'] : 0);
        if ($newQty > (int) $variant['stock_qty']) {
            throw new ApiException(
                sprintf('Only %d unit(s) available for SKU %s.', (int) $variant['stock_qty'], $variant['sku']),
                409
            );
        }

        if ($existing !== false) {
            $upd = $this->pdo->prepare('UPDATE cart_items SET quantity = :qty WHERE id = :id');
            $upd->execute(['qty' => $newQty, 'id' => (int) $existing['id']]);
        } else {
            $ins = $this->pdo->prepare(
                'INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (:cart_id, :variant_id, :qty)'
            );
            $ins->execute(['cart_id' => $cartId, 'variant_id' => $variantId, 'qty' => $newQty]);
        }

        return $this->getCartPayload($userId, $resolved['guest_token']);
    }

    /**
     * @return array<string, mixed>
     */
    public function updateItem(?int $userId, ?string $guestToken, int $cartItemId, int $quantity): array
    {
        if ($quantity < 0) {
            throw new ApiException('Quantity cannot be negative.', 422);
        }

        $resolved = $this->resolveCart($userId, $guestToken, false);
        if ($resolved['cart_id'] === null) {
            throw new ApiException('Cart not found.', 404);
        }

        $stmt = $this->pdo->prepare(
            'SELECT id, variant_id FROM cart_items WHERE id = :id AND cart_id = :cart_id LIMIT 1'
        );
        $stmt->execute(['id' => $cartItemId, 'cart_id' => $resolved['cart_id']]);
        $item = $stmt->fetch();
        if ($item === false) {
            throw new ApiException('Cart item not found.', 404);
        }

        if ($quantity === 0) {
            $del = $this->pdo->prepare('DELETE FROM cart_items WHERE id = :id');
            $del->execute(['id' => $cartItemId]);
            return $this->getCartPayload($userId, $resolved['guest_token']);
        }

        $variant = $this->fetchSellableVariant((int) $item['variant_id']);
        if ($quantity > (int) $variant['stock_qty']) {
            throw new ApiException(
                sprintf('Only %d unit(s) available for SKU %s.', (int) $variant['stock_qty'], $variant['sku']),
                409
            );
        }

        $upd = $this->pdo->prepare('UPDATE cart_items SET quantity = :qty WHERE id = :id');
        $upd->execute(['qty' => $quantity, 'id' => $cartItemId]);

        return $this->getCartPayload($userId, $resolved['guest_token']);
    }

    /**
     * @return array<string, mixed>
     */
    public function removeItem(?int $userId, ?string $guestToken, int $cartItemId): array
    {
        $resolved = $this->resolveCart($userId, $guestToken, false);
        if ($resolved['cart_id'] === null) {
            throw new ApiException('Cart not found.', 404);
        }

        $del = $this->pdo->prepare('DELETE FROM cart_items WHERE id = :id AND cart_id = :cart_id');
        $del->execute(['id' => $cartItemId, 'cart_id' => $resolved['cart_id']]);
        if ($del->rowCount() === 0) {
            throw new ApiException('Cart item not found.', 404);
        }

        return $this->getCartPayload($userId, $resolved['guest_token']);
    }

    /**
     * Merges a guest cart into an authenticated user's cart on login/register.
     */
    public function mergeGuestCartToUser(int $userId, ?string $guestToken): void
    {
        if ($guestToken === null) {
            return;
        }

        $guestStmt = $this->pdo->prepare('SELECT id FROM carts WHERE guest_token = :token LIMIT 1');
        $guestStmt->execute(['token' => $guestToken]);
        $guestCart = $guestStmt->fetch();
        if ($guestCart === false) {
            return;
        }

        $guestCartId = (int) $guestCart['id'];
        $startedTx = !$this->pdo->inTransaction();
        if ($startedTx) {
            $this->pdo->beginTransaction();
        }

        try {
            $userCart = $this->resolveCart($userId, null, true);
            $userCartId = (int) $userCart['cart_id'];

            $itemsStmt = $this->pdo->prepare('
                SELECT ci.variant_id, ci.quantity, pv.stock_qty, pv.is_active, p.status AS product_status
                FROM cart_items ci
                INNER JOIN product_variants pv ON pv.id = ci.variant_id
                INNER JOIN products p ON p.id = pv.product_id
                WHERE ci.cart_id = :guest_cart_id
            ');
            $itemsStmt->execute(['guest_cart_id' => $guestCartId]);
            $guestItems = $itemsStmt->fetchAll();

            foreach ($guestItems as $item) {
                $stockQty = (int) $item['stock_qty'];
                if ($item['product_status'] !== 'active' || (int) $item['is_active'] !== 1 || $stockQty <= 0) {
                    continue;
                }

                $variantId = (int) $item['variant_id'];
                $incomingQty = (int) $item['quantity'];

                $existingStmt = $this->pdo->prepare(
                    'SELECT id, quantity FROM cart_items WHERE cart_id = :cart_id AND variant_id = :variant_id LIMIT 1'
                );
                $existingStmt->execute(['cart_id' => $userCartId, 'variant_id' => $variantId]);
                $existing = $existingStmt->fetch();

                if ($existing !== false) {
                    $mergedQty = min($stockQty, (int) $existing['quantity'] + $incomingQty);
                    $upd = $this->pdo->prepare('UPDATE cart_items SET quantity = :qty WHERE id = :id');
                    $upd->execute(['qty' => $mergedQty, 'id' => (int) $existing['id']]);
                } else {
                    $cappedQty = min($stockQty, $incomingQty);
                    $ins = $this->pdo->prepare(
                        'INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (:cart_id, :variant_id, :qty)'
                    );
                    $ins->execute(['cart_id' => $userCartId, 'variant_id' => $variantId, 'qty' => $cappedQty]);
                }
            }

            $delGuest = $this->pdo->prepare('DELETE FROM carts WHERE id = :id');
            $delGuest->execute(['id' => $guestCartId]);

            if ($startedTx) {
                $this->pdo->commit();
            }
        } catch (Throwable $e) {
            if ($startedTx && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function fetchSellableVariant(int $variantId): array
    {
        $stmt = $this->pdo->prepare('
            SELECT pv.id, pv.sku, pv.stock_qty, pv.is_active, p.status AS product_status
            FROM product_variants pv
            INNER JOIN products p ON p.id = pv.product_id
            WHERE pv.id = :id
            LIMIT 1
        ');
        $stmt->execute(['id' => $variantId]);
        $variant = $stmt->fetch();

        if ($variant === false || $variant['product_status'] !== 'active' || (int) $variant['is_active'] !== 1) {
            throw new ApiException('Selected product variant is unavailable.', 404);
        }

        if ((int) $variant['stock_qty'] <= 0) {
            throw new ApiException('This size/color variant is currently out of stock.', 409);
        }

        return $variant;
    }
}
