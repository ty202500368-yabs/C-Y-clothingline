<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use App\Security\AuthMiddleware;
use App\Services\ImageUploadService;
use App\Services\OrderService;
use App\Services\StoreSettingsService;
use PDO;
use Throwable;

final class AdminController
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly AuthMiddleware $auth,
        private readonly OrderService $orderService,
        private readonly StoreSettingsService $settings
    ) {
    }

    public function dashboard(Request $request): void
    {
        $this->auth->requireAdmin($request);

        $salesStmt = $this->pdo->query("
            SELECT
                COALESCE(SUM(CASE WHEN status NOT IN ('cancelled', 'refunded') THEN total_amount ELSE 0 END), 0) AS gross_revenue,
                COUNT(*) AS total_orders,
                SUM(CASE WHEN status IN ('pending', 'paid', 'processing') THEN 1 ELSE 0 END) AS active_orders
            FROM orders
        ");
        $summary = $salesStmt->fetch();

        $lowStockStmt = $this->pdo->query('
            SELECT
                pv.id,
                pv.sku,
                pv.size,
                pv.color_name,
                pv.stock_qty,
                pv.low_stock_threshold,
                p.id AS product_id,
                p.name AS product_name
            FROM product_variants pv
            INNER JOIN products p ON p.id = pv.product_id
            WHERE pv.is_active = 1 AND pv.stock_qty <= pv.low_stock_threshold
            ORDER BY pv.stock_qty ASC, pv.id ASC
            LIMIT 20
        ');

        $recentOrdersStmt = $this->pdo->query('
            SELECT id, order_number, status, payment_status, total_amount, shipping_name, created_at
            FROM orders
            ORDER BY created_at DESC, id DESC
            LIMIT 10
        ');

        Response::ok([
            'summary' => [
                'gross_revenue' => number_format((float) ($summary['gross_revenue'] ?? 0), 2, '.', ''),
                'total_orders' => (int) ($summary['total_orders'] ?? 0),
                'active_orders' => (int) ($summary['active_orders'] ?? 0),
            ],
            'low_stock_variants' => $lowStockStmt->fetchAll(),
            'recent_orders' => $recentOrdersStmt->fetchAll(),
        ]);
    }

    public function products(Request $request): void
    {
        $this->auth->requireAdmin($request);

        $stmt = $this->pdo->query('
            SELECT
                p.*,
                c.name AS category_name,
                COUNT(pv.id) AS variant_count,
                COALESCE(SUM(pv.stock_qty), 0) AS total_stock
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            LEFT JOIN product_variants pv ON pv.product_id = p.id
            GROUP BY p.id
            ORDER BY p.created_at DESC, p.id DESC
        ');
        $products = $stmt->fetchAll();

        if ($products !== []) {
            $varStmt = $this->pdo->query('
                SELECT * FROM product_variants ORDER BY product_id ASC, id ASC
            ');
            $byProduct = [];
            foreach ($varStmt->fetchAll() as $variant) {
                $byProduct[(int) $variant['product_id']][] = $variant;
            }

            $imgStmt = $this->pdo->query('
                SELECT * FROM product_images ORDER BY product_id ASC, is_primary DESC, sort_order ASC, id ASC
            ');
            $imagesByProduct = [];
            foreach ($imgStmt->fetchAll() as $img) {
                $imagesByProduct[(int) $img['product_id']][] = $img;
            }

            foreach ($products as &$product) {
                $pid = (int) $product['id'];
                $product['variants'] = $byProduct[$pid] ?? [];
                $product['images'] = $imagesByProduct[$pid] ?? [];
            }
            unset($product);
        }

        Response::ok(['products' => $products]);
    }

    public function createProduct(Request $request): void
    {
        $this->auth->requireAdmin($request);
        $body = $request->body;

        $name = trim((string) ($body['name'] ?? ''));
        $basePrice = $body['base_price'] ?? null;
        if ($name === '' || !is_numeric($basePrice) || (float) $basePrice < 0) {
            throw new ApiException('Valid product name and base_price (>= 0) are required.', 422);
        }

        $slug = $this->slugify((string) ($body['slug'] ?? $name));
        $status = (string) ($body['status'] ?? 'draft');
        if (!in_array($status, ['draft', 'active', 'archived'], true)) {
            throw new ApiException('Invalid product status.', 422);
        }

        $categoryId = isset($body['category_id']) && $body['category_id'] !== '' ? (int) $body['category_id'] : null;

        $this->pdo->beginTransaction();
        try {
            $ins = $this->pdo->prepare('
                INSERT INTO products (category_id, name, slug, description, material_care, fit_type, base_price, status)
                VALUES (:category_id, :name, :slug, :description, :material_care, :fit_type, :base_price, :status)
            ');
            $ins->execute([
                'category_id' => $categoryId,
                'name' => $name,
                'slug' => $slug,
                'description' => trim((string) ($body['description'] ?? '')) ?: null,
                'material_care' => trim((string) ($body['material_care'] ?? '')) ?: null,
                'fit_type' => trim((string) ($body['fit_type'] ?? '')) ?: null,
                'base_price' => number_format((float) $basePrice, 2, '.', ''),
                'status' => $status,
            ]);
            $productId = (int) $this->pdo->lastInsertId();

            if (!empty($body['image_url'])) {
                $imgIns = $this->pdo->prepare('
                    INSERT INTO product_images (product_id, variant_id, image_url, alt_text, is_primary, sort_order)
                    VALUES (:product_id, NULL, :image_url, :alt_text, 1, 1)
                ');
                $imgIns->execute([
                    'product_id' => $productId,
                    'image_url' => trim((string) $body['image_url']),
                    'alt_text' => $name,
                ]);
            }

            if (!empty($body['variants']) && is_array($body['variants'])) {
                foreach ($body['variants'] as $variantInput) {
                    if (is_array($variantInput)) {
                        $this->insertVariantRecord($productId, $variantInput);
                    }
                }
            }

            $this->pdo->commit();

            $fetch = $this->pdo->prepare('SELECT * FROM products WHERE id = :id LIMIT 1');
            $fetch->execute(['id' => $productId]);
            Response::created(['product' => $fetch->fetch()], 'Product created.');
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function updateProduct(Request $request, array $params): void
    {
        $this->auth->requireAdmin($request);
        $productId = (int) ($params['id'] ?? 0);

        $existing = $this->pdo->prepare('SELECT * FROM products WHERE id = :id LIMIT 1');
        $existing->execute(['id' => $productId]);
        $product = $existing->fetch();
        if ($product === false) {
            throw new ApiException('Product not found.', 404);
        }

        $body = $request->body;
        $status = (string) ($body['status'] ?? $product['status']);
        if (!in_array($status, ['draft', 'active', 'archived'], true)) {
            throw new ApiException('Invalid product status.', 422);
        }

        $basePrice = array_key_exists('base_price', $body) ? $body['base_price'] : $product['base_price'];
        if (!is_numeric($basePrice) || (float) $basePrice < 0) {
            throw new ApiException('base_price must be >= 0.', 422);
        }

        $upd = $this->pdo->prepare('
            UPDATE products
            SET category_id = :category_id,
                name = :name,
                slug = :slug,
                description = :description,
                material_care = :material_care,
                fit_type = :fit_type,
                base_price = :base_price,
                status = :status
            WHERE id = :id
        ');
        $upd->execute([
            'category_id' => array_key_exists('category_id', $body)
                ? ($body['category_id'] !== null && $body['category_id'] !== '' ? (int) $body['category_id'] : null)
                : $product['category_id'],
            'name' => trim((string) ($body['name'] ?? $product['name'])),
            'slug' => array_key_exists('slug', $body) ? $this->slugify((string) $body['slug']) : $product['slug'],
            'description' => array_key_exists('description', $body) ? ($body['description'] ?: null) : $product['description'],
            'material_care' => array_key_exists('material_care', $body) ? ($body['material_care'] ?: null) : $product['material_care'],
            'fit_type' => array_key_exists('fit_type', $body) ? ($body['fit_type'] ?: null) : $product['fit_type'],
            'base_price' => number_format((float) $basePrice, 2, '.', ''),
            'status' => $status,
            'id' => $productId,
        ]);

        $existing->execute(['id' => $productId]);
        Response::ok(['product' => $existing->fetch()], 'Product updated.');
    }

    public function addVariant(Request $request, array $params): void
    {
        $this->auth->requireAdmin($request);
        $productId = (int) ($params['id'] ?? 0);

        $check = $this->pdo->prepare('SELECT id FROM products WHERE id = :id LIMIT 1');
        $check->execute(['id' => $productId]);
        if ($check->fetch() === false) {
            throw new ApiException('Product not found.', 404);
        }

        $this->pdo->beginTransaction();
        try {
            $variantId = $this->insertVariantRecord($productId, $request->body);
            $this->pdo->commit();

            $stmt = $this->pdo->prepare('SELECT * FROM product_variants WHERE id = :id LIMIT 1');
            $stmt->execute(['id' => $variantId]);
            Response::created(['variant' => $stmt->fetch()], 'Variant created.');
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function updateVariant(Request $request, array $params): void
    {
        $this->auth->requireAdmin($request);
        $variantId = (int) ($params['id'] ?? 0);
        $body = $request->body;

        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM product_variants WHERE id = :id FOR UPDATE');
            $stmt->execute(['id' => $variantId]);
            $variant = $stmt->fetch();
            if ($variant === false) {
                throw new ApiException('Variant not found.', 404);
            }

            $oldStock = (int) $variant['stock_qty'];
            $newStock = $oldStock;
            if (array_key_exists('stock_delta', $body)) {
                $newStock = $oldStock + (int) $body['stock_delta'];
            } elseif (array_key_exists('stock_qty', $body)) {
                $newStock = (int) $body['stock_qty'];
            }

            if ($newStock < 0) {
                throw new ApiException('Resulting stock_qty cannot be negative.', 422);
            }

            $priceOverride = array_key_exists('price_override', $body)
                ? ($body['price_override'] !== null && $body['price_override'] !== '' ? number_format((float) $body['price_override'], 2, '.', '') : null)
                : $variant['price_override'];

            if ($priceOverride !== null && (float) $priceOverride < 0) {
                throw new ApiException('price_override must be >= 0.', 422);
            }

            $upd = $this->pdo->prepare('
                UPDATE product_variants
                SET price_override = :price_override,
                    stock_qty = :stock_qty,
                    low_stock_threshold = :low_stock_threshold,
                    is_active = :is_active
                WHERE id = :id
            ');
            $upd->execute([
                'price_override' => $priceOverride,
                'stock_qty' => $newStock,
                'low_stock_threshold' => array_key_exists('low_stock_threshold', $body)
                    ? max(0, (int) $body['low_stock_threshold'])
                    : (int) $variant['low_stock_threshold'],
                'is_active' => array_key_exists('is_active', $body)
                    ? ((int) (bool) $body['is_active'])
                    : (int) $variant['is_active'],
                'id' => $variantId,
            ]);

            $delta = $newStock - $oldStock;
            if ($delta !== 0) {
                $reason = $delta > 0 ? 'restock' : 'manual_adjustment';
                $note = trim((string) ($body['adjustment_notes'] ?? 'Admin stock update'));
                $mov = $this->pdo->prepare('
                    INSERT INTO inventory_movements (variant_id, order_id, change_qty, reason, notes)
                    VALUES (:variant_id, NULL, :change_qty, :reason, :notes)
                ');
                $mov->execute([
                    'variant_id' => $variantId,
                    'change_qty' => $delta,
                    'reason' => $reason,
                    'notes' => $note !== '' ? $note : 'Admin stock update',
                ]);
            }

            $this->pdo->commit();

            $fetch = $this->pdo->prepare('SELECT * FROM product_variants WHERE id = :id LIMIT 1');
            $fetch->execute(['id' => $variantId]);
            Response::ok(['variant' => $fetch->fetch()], 'Variant updated.');
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function orders(Request $request): void
    {
        $this->auth->requireAdmin($request);

        $status = trim((string) ($request->query['status'] ?? ''));
        $page = max(1, (int) ($request->query['page'] ?? 1));
        $perPage = min(50, max(1, (int) ($request->query['per_page'] ?? 20)));
        $offset = ($page - 1) * $perPage;

        $where = '';
        $params = [];
        if ($status !== '') {
            $where = 'WHERE o.status = :status';
            $params['status'] = $status;
        }

        $stmt = $this->pdo->prepare("
            SELECT o.*, u.name AS customer_name, u.email AS customer_email
            FROM orders o
            LEFT JOIN users u ON u.id = o.user_id
            $where
            ORDER BY o.created_at DESC, o.id DESC
            LIMIT :limit OFFSET :offset
        ");
        foreach ($params as $k => $v) {
            $stmt->bindValue(':' . $k, $v);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        Response::ok(['orders' => $stmt->fetchAll()]);
    }

    public function orderDetail(Request $request, array $params): void
    {
        $this->auth->requireAdmin($request);
        $orderId = (int) ($params['id'] ?? 0);

        Response::ok(['order' => $this->orderService->getOrderDetailById($orderId)]);
    }

    public function updateOrderStatus(Request $request, array $params): void
    {
        $this->auth->requireAdmin($request);
        $orderId = (int) ($params['id'] ?? 0);
        $body = $request->body;

        $allowedStatuses = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];
        $allowedPaymentStatuses = ['unpaid', 'paid', 'failed', 'refunded'];

        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM orders WHERE id = :id FOR UPDATE');
            $stmt->execute(['id' => $orderId]);
            $order = $stmt->fetch();
            if ($order === false) {
                throw new ApiException('Order not found.', 404);
            }

            $newStatus = (string) ($body['status'] ?? $order['status']);
            if (!in_array($newStatus, $allowedStatuses, true)) {
                throw new ApiException('Invalid order status.', 422);
            }

            $newPaymentStatus = (string) ($body['payment_status'] ?? $order['payment_status']);
            if (!in_array($newPaymentStatus, $allowedPaymentStatuses, true)) {
                throw new ApiException('Invalid payment_status.', 422);
            }

            $tracking = array_key_exists('tracking_number', $body)
                ? (trim((string) $body['tracking_number']) ?: null)
                : $order['tracking_number'];

            $upd = $this->pdo->prepare('
                UPDATE orders
                SET status = :status,
                    payment_status = :payment_status,
                    tracking_number = :tracking_number
                WHERE id = :id
            ');
            $upd->execute([
                'status' => $newStatus,
                'payment_status' => $newPaymentStatus,
                'tracking_number' => $tracking,
                'id' => $orderId,
            ]);

            if (
                $newStatus === 'cancelled' &&
                !in_array($order['status'], ['cancelled', 'refunded'], true)
            ) {
                $this->orderService->restoreOrderStock($orderId, 'Admin cancelled ' . $order['order_number']);
            }

            $this->pdo->commit();

            Response::ok(['order' => $this->orderService->getOrderDetailById($orderId)], 'Order updated.');
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function heroBanner(Request $request): void
    {
        $this->auth->requireAdmin($request);
        Response::ok([
            'hero_banner_url' => $this->settings->getHeroBannerUrl(),
        ]);
    }

    public function uploadHeroBanner(Request $request): void
    {
        $this->auth->requireAdmin($request);
        $url = $this->settings->replaceHeroBanner($_FILES['image'] ?? null);

        Response::ok([
            'hero_banner_url' => $url,
        ], 'Hero banner updated.');
    }

    public function deleteHeroBanner(Request $request): void
    {
        $this->auth->requireAdmin($request);
        $this->settings->clearHeroBanner();

        Response::ok([
            'hero_banner_url' => null,
        ], 'Hero banner reset to default.');
    }

    public function uploadProductImage(Request $request, array $params): void
    {
        $this->auth->requireAdmin($request);
        $productId = (int) ($params['id'] ?? 0);

        $check = $this->pdo->prepare('SELECT id, name FROM products WHERE id = :id LIMIT 1');
        $check->execute(['id' => $productId]);
        $product = $check->fetch();
        if ($product === false) {
            throw new ApiException('Product not found.', 404);
        }

        $stored = ImageUploadService::storeUploadedImage($_FILES['image'] ?? null, 'products', 'prod_' . $productId);
        $imageUrl = $stored['url'];
        $targetPath = $stored['path'];
        $isPrimary = !empty($_POST['is_primary']) && $_POST['is_primary'] !== '0' ? 1 : 0;
        $variantId = isset($_POST['variant_id']) && $_POST['variant_id'] !== '' ? (int) $_POST['variant_id'] : null;
        $altText = trim((string) ($_POST['alt_text'] ?? '')) ?: (string) $product['name'];

        $this->pdo->beginTransaction();
        try {
            if ($isPrimary === 1) {
                $clear = $this->pdo->prepare('UPDATE product_images SET is_primary = 0 WHERE product_id = :product_id');
                $clear->execute(['product_id' => $productId]);
            }

            $ins = $this->pdo->prepare('
                INSERT INTO product_images (product_id, variant_id, image_url, alt_text, is_primary, sort_order)
                VALUES (:product_id, :variant_id, :image_url, :alt_text, :is_primary, 1)
            ');
            $ins->execute([
                'product_id' => $productId,
                'variant_id' => $variantId,
                'image_url' => $imageUrl,
                'alt_text' => $altText,
                'is_primary' => $isPrimary,
            ]);
            $imgId = (int) $this->pdo->lastInsertId();
            $this->pdo->commit();

            $fetch = $this->pdo->prepare('SELECT * FROM product_images WHERE id = :id LIMIT 1');
            $fetch->execute(['id' => $imgId]);
            Response::created(['image' => $fetch->fetch()], 'Image uploaded.');
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            if (is_file($targetPath)) {
                @unlink($targetPath);
            }
            throw $e;
        }
    }

    public function deleteProductImage(Request $request, array $params): void
    {
        $this->auth->requireAdmin($request);
        $imageId = (int) ($params['id'] ?? 0);

        $stmt = $this->pdo->prepare('SELECT * FROM product_images WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $imageId]);
        $img = $stmt->fetch();
        if ($img === false) {
            throw new ApiException('Image not found.', 404);
        }

        $del = $this->pdo->prepare('DELETE FROM product_images WHERE id = :id');
        $del->execute(['id' => $imageId]);

        ImageUploadService::deleteLocalUpload((string) ($img['image_url'] ?? ''), 'products');

        Response::ok([], 'Image deleted.');
    }

    private function insertVariantRecord(int $productId, array $input): int
    {
        $sku = strtoupper(trim((string) ($input['sku'] ?? '')));
        $size = trim((string) ($input['size'] ?? ''));
        $colorName = trim((string) ($input['color_name'] ?? ''));

        if ($sku === '' || $size === '' || $colorName === '') {
            throw new ApiException('Variant sku, size, and color_name are required.', 422);
        }

        $stockQty = max(0, (int) ($input['stock_qty'] ?? 0));
        $lowThreshold = max(0, (int) ($input['low_stock_threshold'] ?? 5));
        $priceOverride = isset($input['price_override']) && $input['price_override'] !== ''
            ? number_format((float) $input['price_override'], 2, '.', '')
            : null;

        $ins = $this->pdo->prepare('
            INSERT INTO product_variants (
                product_id, sku, size, color_name, color_hex, price_override, stock_qty, low_stock_threshold, is_active
            ) VALUES (
                :product_id, :sku, :size, :color_name, :color_hex, :price_override, :stock_qty, :low_stock_threshold, 1
            )
        ');
        $ins->execute([
            'product_id' => $productId,
            'sku' => $sku,
            'size' => $size,
            'color_name' => $colorName,
            'color_hex' => trim((string) ($input['color_hex'] ?? '')) ?: null,
            'price_override' => $priceOverride,
            'stock_qty' => $stockQty,
            'low_stock_threshold' => $lowThreshold,
        ]);
        $variantId = (int) $this->pdo->lastInsertId();

        if ($stockQty > 0) {
            $mov = $this->pdo->prepare('
                INSERT INTO inventory_movements (variant_id, order_id, change_qty, reason, notes)
                VALUES (:variant_id, NULL, :change_qty, :reason, :notes)
            ');
            $mov->execute([
                'variant_id' => $variantId,
                'change_qty' => $stockQty,
                'reason' => 'initial_stock',
                'notes' => 'Initial SKU creation',
            ]);
        }

        return $variantId;
    }

    private function slugify(string $value): string
    {
        $slug = strtolower(trim($value));
        $slug = preg_replace('/[^a-z0-9]+/', '-', $slug) ?? '';
        $slug = trim($slug, '-');
        if ($slug === '') {
            throw new ApiException('Slug cannot be empty.', 422);
        }
        return $slug;
    }
}
