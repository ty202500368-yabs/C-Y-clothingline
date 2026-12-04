<?php

declare(strict_types=1);

// Serve existing static assets (e.g., /uploads/products/...) directly under php -S
if (PHP_SAPI === 'cli-server') {
    $reqPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $staticFile = __DIR__ . $reqPath;
    if ($reqPath !== '/' && is_file($staticFile)) {
        return false;
    }
}

use App\Controllers\AddressController;
use App\Controllers\AdminController;
use App\Controllers\AuthController;
use App\Controllers\CartController;
use App\Controllers\CategoryController;
use App\Controllers\OrderController;
use App\Controllers\ProductController;
use App\Controllers\StorefrontController;
use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Http\Router;
use App\Security\AuthMiddleware;
use App\Security\GoogleTokenVerifier;
use App\Services\CartService;
use App\Services\Mailer;
use App\Services\OrderService;
use App\Services\OtpService;
use App\Services\StoreSettingsService;

// Simple PSR-4 style autoloader for App\*
spl_autoload_register(static function (string $class): void {
    $prefix = 'App\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $relative = str_replace('\\', '/', substr($class, strlen($prefix)));
    $file = dirname(__DIR__) . '/src/' . $relative . '.php';
    if (is_file($file)) {
        require_once $file;
    }
});

$config = require dirname(__DIR__) . '/config/config.php';
require_once dirname(__DIR__) . '/config/database.php';

// CORS Headers
$corsOrigin = (string) ($config['cors']['origin'] ?? '*');
header('Access-Control-Allow-Origin: ' . $corsOrigin);
header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Guest-Token');
header('Access-Control-Max-Age: 86400');

$request = Request::capture();
if ($request->method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    $pdo = Database::connection($config['db']);

    $auth = new AuthMiddleware($pdo, (string) $config['jwt']['secret']);
    $cartService = new CartService($pdo);
    $orderService = new OrderService($pdo, $cartService, $config['shipping']);
    $googleVerifier = new GoogleTokenVerifier(
        (string) ($config['google']['client_id'] ?? ''),
        dirname(__DIR__) . '/storage/google_jwks.json'
    );
    $mailer = new Mailer(
        $config['mail'] ?? [],
        dirname(__DIR__) . '/storage/mail.log',
        !empty($config['debug'])
    );
    $otpService = new OtpService($pdo, $mailer, (string) $config['jwt']['secret']);

    $authController = new AuthController(
        $pdo,
        $auth,
        $cartService,
        $googleVerifier,
        $otpService,
        $config['jwt'],
        !empty($config['google']['otp_on_google'])
    );
    $categoryController = new CategoryController($pdo);
    $productController = new ProductController($pdo);
    $storeSettingsService = new StoreSettingsService($pdo);
    $storefrontController = new StorefrontController($storeSettingsService);
    $cartController = new CartController($auth, $cartService);
    $addressController = new AddressController($pdo, $auth);
    $orderController = new OrderController($pdo, $auth, $orderService);
    $adminController = new AdminController($pdo, $auth, $orderService, $storeSettingsService);

    $router = new Router();

    // Health Check
    $router->get('/api/health', static function () use ($pdo): void {
        $pdo->query('SELECT 1');
        Response::ok(['status' => 'healthy', 'timestamp' => date(DATE_ATOM)]);
    });

    // Auth
    $router->post('/api/auth/register', static fn (Request $r) => $authController->register($r));
    $router->post('/api/auth/login', static fn (Request $r) => $authController->login($r));
    $router->post('/api/auth/google', static fn (Request $r) => $authController->googleLogin($r));
    $router->post('/api/auth/verify-code', static fn (Request $r) => $authController->verifyCode($r));
    $router->post('/api/auth/resend-code', static fn (Request $r) => $authController->resendCode($r));
    $router->get('/api/auth/me', static fn (Request $r) => $authController->me($r));

    // Storefront Catalog & Settings
    $router->get('/api/storefront/hero', static fn (Request $r) => $storefrontController->hero($r));
    $router->get('/api/categories', static fn (Request $r) => $categoryController->index($r));
    $router->get('/api/products', static fn (Request $r) => $productController->index($r));
    $router->get('/api/products/{slug}', static fn (Request $r, array $p) => $productController->show($r, $p));

    // Cart (Guest or Authenticated)
    $router->get('/api/cart', static fn (Request $r) => $cartController->show($r));
    $router->post('/api/cart/items', static fn (Request $r) => $cartController->addItem($r));
    $router->patch('/api/cart/items/{id}', static fn (Request $r, array $p) => $cartController->updateItem($r, $p));
    $router->delete('/api/cart/items/{id}', static fn (Request $r, array $p) => $cartController->removeItem($r, $p));

    // Saved Addresses (Authenticated)
    $router->get('/api/addresses', static fn (Request $r) => $addressController->index($r));
    $router->post('/api/addresses', static fn (Request $r) => $addressController->store($r));
    $router->delete('/api/addresses/{id}', static fn (Request $r, array $p) => $addressController->destroy($r, $p));

    // Checkout & Orders
    $router->post('/api/orders/checkout', static fn (Request $r) => $orderController->checkout($r));
    $router->get('/api/orders', static fn (Request $r) => $orderController->index($r));
    $router->get('/api/orders/{orderNumber}', static fn (Request $r, array $p) => $orderController->show($r, $p));
    $router->post('/api/orders/{orderNumber}/cancel', static fn (Request $r, array $p) => $orderController->cancel($r, $p));

    // Admin Dashboard & Management
    $router->get('/api/admin/dashboard', static fn (Request $r) => $adminController->dashboard($r));
    $router->get('/api/admin/hero-banner', static fn (Request $r) => $adminController->heroBanner($r));
    $router->post('/api/admin/hero-banner', static fn (Request $r) => $adminController->uploadHeroBanner($r));
    $router->delete('/api/admin/hero-banner', static fn (Request $r) => $adminController->deleteHeroBanner($r));
    $router->get('/api/admin/products', static fn (Request $r) => $adminController->products($r));
    $router->post('/api/admin/products', static fn (Request $r) => $adminController->createProduct($r));
    $router->patch('/api/admin/products/{id}', static fn (Request $r, array $p) => $adminController->updateProduct($r, $p));
    $router->post('/api/admin/products/{id}/variants', static fn (Request $r, array $p) => $adminController->addVariant($r, $p));
    $router->patch('/api/admin/variants/{id}', static fn (Request $r, array $p) => $adminController->updateVariant($r, $p));
    $router->post('/api/admin/products/{id}/images', static fn (Request $r, array $p) => $adminController->uploadProductImage($r, $p));
    $router->delete('/api/admin/images/{id}', static fn (Request $r, array $p) => $adminController->deleteProductImage($r, $p));
    $router->get('/api/admin/orders', static fn (Request $r) => $adminController->orders($r));
    $router->get('/api/admin/orders/{id}', static fn (Request $r, array $p) => $adminController->orderDetail($r, $p));
    $router->patch('/api/admin/orders/{id}/status', static fn (Request $r, array $p) => $adminController->updateOrderStatus($r, $p));

    $router->dispatch($request);
} catch (ApiException $e) {
    Response::error($e->getMessage(), $e->statusCode, $e->errors);
} catch (PDOException $e) {
    $isDuplicate = ($e->errorInfo[1] ?? null) === 1062;
    if ($isDuplicate) {
        Response::error('Duplicate value conflicts with an existing record.', 409);
    }
    $msg = !empty($config['debug']) ? $e->getMessage() : 'Database error occurred.';
    Response::error($msg, 500);
} catch (Throwable $e) {
    $msg = !empty($config['debug']) ? $e->getMessage() : 'Internal server error.';
    Response::error($msg, 500);
}
