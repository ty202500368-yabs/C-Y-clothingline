<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\Request;
use App\Http\Response;
use App\Services\StoreSettingsService;

final class StorefrontController
{
    public function __construct(private readonly StoreSettingsService $settings)
    {
    }

    public function hero(Request $request): void
    {
        Response::ok([
            'hero_banner_url' => $this->settings->getHeroBannerUrl(),
        ]);
    }
}
