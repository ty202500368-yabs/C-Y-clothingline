<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Security\AuthMiddleware;
use App\Services\OrderService;
use PDO;

final class OrderController
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly AuthMiddleware $auth,
        private readonly OrderService $orderService
    ) {
    }

    public function checkout(Request $request): void
    {
        $user = $this->auth->optionalUser($request);
        $order = $this->orderService->checkout($user, $request->guestToken(), $request->body);

        Response::created(['order' => $order], 'Order placed successfully.');
    }

    public function index(Request $request): void
    {
        $user = $this->auth->requireUser($request);

        $stmt = $this->pdo->prepare('
            SELECT id, order_number, status, payment_status, payment_method, subtotal, shipping_fee, discount_amount, total_amount, tracking_number, created_at
            FROM orders
            WHERE user_id = :user_id
            ORDER BY created_at DESC, id DESC
        ');
        $stmt->execute(['user_id' => (int) $user['id']]);

        Response::ok(['orders' => $stmt->fetchAll()]);
    }

    public function show(Request $request, array $params): void
    {
        $order = $this->authorizeOrderLookup($request, (string) ($params['orderNumber'] ?? ''));
        Response::ok(['order' => $this->orderService->getOrderDetailById((int) $order['id'])]);
    }

    public function cancel(Request $request, array $params): void
    {
        $order = $this->authorizeOrderLookup($request, (string) ($params['orderNumber'] ?? ''));
        $updated = $this->orderService->cancelOrder((int) $order['id'], 'Customer cancelled order');

        Response::ok(['order' => $updated], 'Order cancelled and stock restored.');
    }

    /**
     * Authorizes access for authenticated owner, admin, or guest with matching email.
     *
     * @return array<string, mixed>
     */
    private function authorizeOrderLookup(Request $request, string $orderNumber): array
    {
        $orderNumber = trim($orderNumber);
        if ($orderNumber === '') {
            throw new ApiException('Order number is required.', 400);
        }

        $stmt = $this->pdo->prepare('SELECT * FROM orders WHERE order_number = :order_number LIMIT 1');
        $stmt->execute(['order_number' => $orderNumber]);
        $order = $stmt->fetch();
        if ($order === false) {
            throw new ApiException('Order not found.', 404);
        }

        $user = $this->auth->optionalUser($request);
        if ($user !== null) {
            if (($user['role'] ?? '') === 'admin' || (int) ($order['user_id'] ?? 0) === (int) $user['id']) {
                return $order;
            }
            throw new ApiException('You do not have permission to access this order.', 403);
        }

        $email = strtolower(trim((string) ($request->query['email'] ?? $request->body['email'] ?? '')));
        if ($email === '' || strtolower((string) ($order['guest_email'] ?? '')) !== $email) {
            throw new ApiException('Provide the matching guest email or sign in to view this order.', 403);
        }

        return $order;
    }
}
