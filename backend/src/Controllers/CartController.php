<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\Request;
use App\Http\Response;
use App\Security\AuthMiddleware;
use App\Services\CartService;

final class CartController
{
    public function __construct(
        private readonly AuthMiddleware $auth,
        private readonly CartService $cartService
    ) {
    }

    public function show(Request $request): void
    {
        $user = $this->auth->optionalUser($request);
        $userId = $user !== null ? (int) $user['id'] : null;

        $cart = $this->cartService->getCartPayload($userId, $request->guestToken());
        Response::ok(['cart' => $cart]);
    }

    public function addItem(Request $request): void
    {
        $user = $this->auth->optionalUser($request);
        $userId = $user !== null ? (int) $user['id'] : null;

        $variantId = (int) ($request->body['variant_id'] ?? 0);
        $quantity = (int) ($request->body['quantity'] ?? 1);

        $cart = $this->cartService->addItem($userId, $request->guestToken(), $variantId, $quantity);
        Response::ok(['cart' => $cart], 'Item added to cart.');
    }

    public function updateItem(Request $request, array $params): void
    {
        $user = $this->auth->optionalUser($request);
        $userId = $user !== null ? (int) $user['id'] : null;

        $itemId = (int) ($params['id'] ?? 0);
        $quantity = (int) ($request->body['quantity'] ?? 0);

        $cart = $this->cartService->updateItem($userId, $request->guestToken(), $itemId, $quantity);
        Response::ok(['cart' => $cart], 'Cart updated.');
    }

    public function removeItem(Request $request, array $params): void
    {
        $user = $this->auth->optionalUser($request);
        $userId = $user !== null ? (int) $user['id'] : null;

        $itemId = (int) ($params['id'] ?? 0);
        $cart = $this->cartService->removeItem($userId, $request->guestToken(), $itemId);
        Response::ok(['cart' => $cart], 'Item removed from cart.');
    }
}
