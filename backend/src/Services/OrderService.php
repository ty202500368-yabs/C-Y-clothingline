<?php

declare(strict_types=1);

namespace App\Services;

use App\Http\ApiException;
use PDO;
use Throwable;

final class OrderService
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly CartService $cartService,
        private readonly array $shippingConfig
    ) {
    }

    /**
     * Executes atomic checkout inside a MySQL transaction with row-level variant locks.
     *
     * @return array<string, mixed>
     */
    public function checkout(?array $user, ?string $guestToken, array $input): array
    {
        $userId = $user !== null ? (int) $user['id'] : null;
        $cart = $this->cartService->resolveCart($userId, $guestToken, false);
        if ($cart['cart_id'] === null) {
            throw new ApiException('Your shopping cart is empty.', 422);
        }

        $guestEmail = null;
        if ($userId === null) {
            $guestEmail = strtolower(trim((string) ($input['guest_email'] ?? '')));
            if (!filter_var($guestEmail, FILTER_VALIDATE_EMAIL)) {
                throw new ApiException('A valid guest_email is required for guest checkout.', 422);
            }
        }

        $shipping = $this->resolveShippingSnapshot($userId, $input);
        $paymentMethod = trim((string) ($input['payment_method'] ?? 'cod'));
        $allowedMethods = ['cod', 'card', 'gcash', 'bank_transfer'];
        if (!in_array($paymentMethod, $allowedMethods, true)) {
            throw new ApiException('Unsupported payment_method.', 422);
        }
        $notes = isset($input['notes']) ? trim((string) $input['notes']) : null;
        if ($notes === '') {
            $notes = null;
        }

        $this->pdo->beginTransaction();
        try {
            $cartItemsStmt = $this->pdo->prepare('
                SELECT ci.variant_id, ci.quantity
                FROM cart_items ci
                WHERE ci.cart_id = :cart_id
                ORDER BY ci.variant_id ASC
            ');
            $cartItemsStmt->execute(['cart_id' => $cart['cart_id']]);
            $cartRows = $cartItemsStmt->fetchAll();

            if ($cartRows === []) {
                throw new ApiException('Your shopping cart is empty.', 422);
            }

            $variantIds = array_map(static fn (array $r): int => (int) $r['variant_id'], $cartRows);
            $placeholders = implode(',', array_fill(0, count($variantIds), '?'));

            $lockStmt = $this->pdo->prepare("
                SELECT
                    pv.id,
                    pv.sku,
                    pv.size,
                    pv.color_name,
                    pv.stock_qty,
                    pv.is_active,
                    COALESCE(pv.price_override, p.base_price) AS unit_price,
                    p.name AS product_name,
                    p.status AS product_status
                FROM product_variants pv
                INNER JOIN products p ON p.id = pv.product_id
                WHERE pv.id IN ($placeholders)
                ORDER BY pv.id ASC
                FOR UPDATE
            ");
            $lockStmt->execute($variantIds);
            $lockedRows = $lockStmt->fetchAll();

            $variantsById = [];
            foreach ($lockedRows as $row) {
                $variantsById[(int) $row['id']] = $row;
            }

            $subtotal = 0.0;
            $preparedItems = [];

            foreach ($cartRows as $cartRow) {
                $variantId = (int) $cartRow['variant_id'];
                $qty = (int) $cartRow['quantity'];
                $variant = $variantsById[$variantId] ?? null;

                if (
                    $variant === null ||
                    $variant['product_status'] !== 'active' ||
                    (int) $variant['is_active'] !== 1
                ) {
                    throw new ApiException('One or more items in your cart are no longer available.', 409);
                }

                $available = (int) $variant['stock_qty'];
                if ($available < $qty) {
                    throw new ApiException(
                        sprintf(
                            'Insufficient stock for %s (%s / %s). Requested %d, available %d.',
                            $variant['product_name'],
                            $variant['color_name'],
                            $variant['size'],
                            $qty,
                            $available
                        ),
                        409
                    );
                }

                $unitPrice = (float) $variant['unit_price'];
                $lineTotal = round($unitPrice * $qty, 2);
                $subtotal += $lineTotal;

                $preparedItems[] = [
                    'variant_id' => $variantId,
                    'product_name' => $variant['product_name'],
                    'sku' => $variant['sku'],
                    'size' => $variant['size'],
                    'color_name' => $variant['color_name'],
                    'unit_price' => $unitPrice,
                    'quantity' => $qty,
                    'line_total' => $lineTotal,
                ];
            }

            $subtotal = round($subtotal, 2);
            $freeThreshold = (float) ($this->shippingConfig['free_threshold'] ?? 3000.00);
            $flatRate = (float) ($this->shippingConfig['flat_rate'] ?? 150.00);
            $shippingFee = ($subtotal >= $freeThreshold) ? 0.00 : $flatRate;
            $discountAmount = 0.00;
            $totalAmount = round($subtotal + $shippingFee - $discountAmount, 2);

            $orderNumber = $this->generateOrderNumber();

            $orderInsert = $this->pdo->prepare('
                INSERT INTO orders (
                    order_number, user_id, guest_email, status, payment_status, payment_method,
                    subtotal, shipping_fee, discount_amount, total_amount,
                    shipping_name, shipping_phone, shipping_line1, shipping_line2,
                    shipping_city, shipping_state, shipping_postal_code, shipping_country, notes
                ) VALUES (
                    :order_number, :user_id, :guest_email, :status, :payment_status, :payment_method,
                    :subtotal, :shipping_fee, :discount_amount, :total_amount,
                    :shipping_name, :shipping_phone, :shipping_line1, :shipping_line2,
                    :shipping_city, :shipping_state, :shipping_postal_code, :shipping_country, :notes
                )
            ');
            $orderInsert->execute([
                'order_number' => $orderNumber,
                'user_id' => $userId,
                'guest_email' => $guestEmail,
                'status' => 'pending',
                'payment_status' => 'unpaid',
                'payment_method' => $paymentMethod,
                'subtotal' => number_format($subtotal, 2, '.', ''),
                'shipping_fee' => number_format($shippingFee, 2, '.', ''),
                'discount_amount' => number_format($discountAmount, 2, '.', ''),
                'total_amount' => number_format($totalAmount, 2, '.', ''),
                'shipping_name' => $shipping['shipping_name'],
                'shipping_phone' => $shipping['shipping_phone'],
                'shipping_line1' => $shipping['shipping_line1'],
                'shipping_line2' => $shipping['shipping_line2'],
                'shipping_city' => $shipping['shipping_city'],
                'shipping_state' => $shipping['shipping_state'],
                'shipping_postal_code' => $shipping['shipping_postal_code'],
                'shipping_country' => $shipping['shipping_country'],
                'notes' => $notes,
            ]);
            $orderId = (int) $this->pdo->lastInsertId();

            $itemInsert = $this->pdo->prepare('
                INSERT INTO order_items (
                    order_id, variant_id, product_name_snapshot, sku_snapshot,
                    size_snapshot, color_snapshot, unit_price, quantity, line_total
                ) VALUES (
                    :order_id, :variant_id, :product_name, :sku,
                    :size, :color, :unit_price, :quantity, :line_total
                )
            ');
            $stockUpdate = $this->pdo->prepare(
                'UPDATE product_variants SET stock_qty = stock_qty - :qty WHERE id = :variant_id'
            );
            $movementInsert = $this->pdo->prepare('
                INSERT INTO inventory_movements (variant_id, order_id, change_qty, reason, notes)
                VALUES (:variant_id, :order_id, :change_qty, :reason, :notes)
            ');

            foreach ($preparedItems as $item) {
                $itemInsert->execute([
                    'order_id' => $orderId,
                    'variant_id' => $item['variant_id'],
                    'product_name' => $item['product_name'],
                    'sku' => $item['sku'],
                    'size' => $item['size'],
                    'color' => $item['color_name'],
                    'unit_price' => number_format($item['unit_price'], 2, '.', ''),
                    'quantity' => $item['quantity'],
                    'line_total' => number_format($item['line_total'], 2, '.', ''),
                ]);

                $stockUpdate->execute([
                    'qty' => $item['quantity'],
                    'variant_id' => $item['variant_id'],
                ]);

                $movementInsert->execute([
                    'variant_id' => $item['variant_id'],
                    'order_id' => $orderId,
                    'change_qty' => -$item['quantity'],
                    'reason' => 'order_placed',
                    'notes' => 'Stock deducted for ' . $orderNumber,
                ]);
            }

            $clearCart = $this->pdo->prepare('DELETE FROM cart_items WHERE cart_id = :cart_id');
            $clearCart->execute(['cart_id' => $cart['cart_id']]);

            $this->pdo->commit();

            return $this->getOrderDetailById($orderId);
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Cancels an order and restores stock inside a transaction.
     *
     * @return array<string, mixed>
     */
    public function cancelOrder(int $orderId, string $note = 'Order cancelled'): array
    {
        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM orders WHERE id = :id FOR UPDATE');
            $stmt->execute(['id' => $orderId]);
            $order = $stmt->fetch();

            if ($order === false) {
                throw new ApiException('Order not found.', 404);
            }

            if (in_array($order['status'], ['shipped', 'delivered', 'cancelled', 'refunded'], true)) {
                throw new ApiException(
                    sprintf('Cannot cancel an order with status "%s".', $order['status']),
                    409
                );
            }

            $upd = $this->pdo->prepare('UPDATE orders SET status = :status WHERE id = :id');
            $upd->execute(['status' => 'cancelled', 'id' => $orderId]);

            $this->restoreOrderStock($orderId, $note . ' (' . $order['order_number'] . ')');

            $this->pdo->commit();

            return $this->getOrderDetailById($orderId);
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Restores stock quantities for all order_items referencing an active variant.
     * Must be called inside an active transaction.
     */
    public function restoreOrderStock(int $orderId, string $note): void
    {
        $itemsStmt = $this->pdo->prepare(
            'SELECT variant_id, quantity FROM order_items WHERE order_id = :order_id AND variant_id IS NOT NULL'
        );
        $itemsStmt->execute(['order_id' => $orderId]);
        $items = $itemsStmt->fetchAll();

        $stockRestore = $this->pdo->prepare(
            'UPDATE product_variants SET stock_qty = stock_qty + :qty WHERE id = :variant_id'
        );
        $movementInsert = $this->pdo->prepare('
            INSERT INTO inventory_movements (variant_id, order_id, change_qty, reason, notes)
            VALUES (:variant_id, :order_id, :change_qty, :reason, :notes)
        ');

        foreach ($items as $item) {
            $qty = (int) $item['quantity'];
            $variantId = (int) $item['variant_id'];

            $stockRestore->execute([
                'qty' => $qty,
                'variant_id' => $variantId,
            ]);

            $movementInsert->execute([
                'variant_id' => $variantId,
                'order_id' => $orderId,
                'change_qty' => $qty,
                'reason' => 'order_cancelled',
                'notes' => $note,
            ]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function getOrderDetailById(int $orderId): array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM orders WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $orderId]);
        $order = $stmt->fetch();
        if ($order === false) {
            throw new ApiException('Order not found.', 404);
        }

        $itemsStmt = $this->pdo->prepare('SELECT * FROM order_items WHERE order_id = :order_id ORDER BY id ASC');
        $itemsStmt->execute(['order_id' => $orderId]);
        $order['items'] = $itemsStmt->fetchAll();

        return $order;
    }

    /**
     * @return array<string, string|null>
     */
    private function resolveShippingSnapshot(?int $userId, array $input): array
    {
        if ($userId !== null && isset($input['address_id']) && (int) $input['address_id'] > 0) {
            $addrStmt = $this->pdo->prepare(
                'SELECT * FROM addresses WHERE id = :id AND user_id = :user_id LIMIT 1'
            );
            $addrStmt->execute([
                'id' => (int) $input['address_id'],
                'user_id' => $userId,
            ]);
            $address = $addrStmt->fetch();
            if ($address === false) {
                throw new ApiException('Selected shipping address not found.', 404);
            }

            return [
                'shipping_name' => $address['recipient_name'],
                'shipping_phone' => $address['phone'],
                'shipping_line1' => $address['street_line1'],
                'shipping_line2' => $address['street_line2'],
                'shipping_city' => $address['city'],
                'shipping_state' => $address['state_province'],
                'shipping_postal_code' => $address['postal_code'],
                'shipping_country' => $address['country'],
            ];
        }

        $required = [
            'shipping_name' => 'Recipient name',
            'shipping_phone' => 'Phone number',
            'shipping_line1' => 'Street address',
            'shipping_city' => 'City',
            'shipping_state' => 'State/Province',
            'shipping_postal_code' => 'Postal code',
            'shipping_country' => 'Country',
        ];

        $errors = [];
        $snapshot = [];
        foreach ($required as $field => $label) {
            $val = trim((string) ($input[$field] ?? ''));
            if ($val === '') {
                $errors[$field] = "$label is required.";
            }
            $snapshot[$field] = $val;
        }

        if ($errors !== []) {
            throw new ApiException('Please complete all required shipping fields.', 422, $errors);
        }

        $line2 = trim((string) ($input['shipping_line2'] ?? ''));
        $snapshot['shipping_line2'] = $line2 !== '' ? $line2 : null;

        return $snapshot;
    }

    private function generateOrderNumber(): string
    {
        return sprintf('ORD-%s-%s', date('Ymd'), strtoupper(bin2hex(random_bytes(3))));
    }
}
