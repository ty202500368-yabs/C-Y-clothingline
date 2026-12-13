<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\Request;
use App\Http\Response;
use App\Services\StoreSettingsService;

final class StorefrontController
{
    public function __construct(
        private readonly StoreSettingsService $settings,
        private readonly array $shippingConfig = []
    ) {
    }

    public function hero(Request $request): void
    {
        Response::ok([
            'hero_banner_url' => $this->settings->getHeroBannerUrl(),
            'shipping' => [
                'flat_rate' => (float) ($this->shippingConfig['flat_rate'] ?? 150.00),
                'free_threshold' => (float) ($this->shippingConfig['free_threshold'] ?? 3000.00),
            ],
        ]);
    }
}
