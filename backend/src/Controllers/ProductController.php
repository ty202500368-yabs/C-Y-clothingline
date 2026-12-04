<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\ApiException;
use App\Http\Request;
use App\Http\Response;
use PDO;

final class ProductController
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function index(Request $request): void
    {
        $query = $request->query;
        $where = ["p.status = 'active'"];
        $params = [];

        if (!empty($query['category'])) {
            $cat = trim((string) $query['category']);
            if (ctype_digit($cat)) {
                $where[] = 'p.category_id = :category_id';
                $params['category_id'] = (int) $cat;
            } else {
                $where[] = 'c.slug = :category_slug';
                $params['category_slug'] = $cat;
            }
        }

        if (!empty($query['q'])) {
            $search = '%' . trim((string) $query['q']) . '%';
            $where[] = '(p.name LIKE :search_name OR p.description LIKE :search_desc)';
            $params['search_name'] = $search;
            $params['search_desc'] = $search;
        }

        if (!empty($query['size'])) {
            $where[] = 'EXISTS (
                SELECT 1 FROM product_variants pv_s
                WHERE pv_s.product_id = p.id AND pv_s.is_active = 1 AND pv_s.size = :filter_size
            )';
            $params['filter_size'] = trim((string) $query['size']);
        }

        if (!empty($query['color'])) {
            $where[] = 'EXISTS (
                SELECT 1 FROM product_variants pv_c
                WHERE pv_c.product_id = p.id AND pv_c.is_active = 1 AND LOWER(pv_c.color_name) = LOWER(:filter_color)
            )';
            $params['filter_color'] = trim((string) $query['color']);
        }

        if (isset($query['min_price']) && is_numeric($query['min_price'])) {
            $where[] = 'p.base_price >= :min_price';
            $params['min_price'] = (float) $query['min_price'];
        }

        if (isset($query['max_price']) && is_numeric($query['max_price'])) {
            $where[] = 'p.base_price <= :max_price';
            $params['max_price'] = (float) $query['max_price'];
        }

        $sortMap = [
            'newest' => 'p.created_at DESC, p.id DESC',
            'price_asc' => 'p.base_price ASC, p.id DESC',
            'price_desc' => 'p.base_price DESC, p.id DESC',
        ];
        $sortKey = (string) ($query['sort'] ?? 'newest');
        $orderBy = $sortMap[$sortKey] ?? $sortMap['newest'];

        $page = max(1, (int) ($query['page'] ?? 1));
        $perPage = min(48, max(1, (int) ($query['per_page'] ?? 12)));
        $offset = ($page - 1) * $perPage;

        $whereSql = implode(' AND ', $where);

        $countStmt = $this->pdo->prepare("
            SELECT COUNT(*)
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            WHERE $whereSql
        ");
        $countStmt->execute($params);
        $total = (int) $countStmt->fetchColumn();

        $listSql = "
            SELECT
                p.id,
                p.category_id,
                c.name AS category_name,
                c.slug AS category_slug,
                p.name,
                p.slug,
                p.fit_type,
                p.base_price,
                (
                    SELECT pi.image_url
                    FROM product_images pi
                    WHERE pi.product_id = p.id
                    ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC
                    LIMIT 1
                ) AS primary_image,
                (
                    SELECT COALESCE(SUM(pv.stock_qty), 0)
                    FROM product_variants pv
                    WHERE pv.product_id = p.id AND pv.is_active = 1
                ) AS total_stock
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            WHERE $whereSql
            ORDER BY $orderBy
            LIMIT :limit OFFSET :offset
        ";

        $listStmt = $this->pdo->prepare($listSql);
        foreach ($params as $key => $value) {
            $listStmt->bindValue(':' . $key, $value);
        }
        $listStmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $listStmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $listStmt->execute();
        $products = $listStmt->fetchAll();

        // Attach compact color swatches and size list for catalog cards
        if ($products !== []) {
            $productIds = array_map(static fn (array $p): int => (int) $p['id'], $products);
            $placeholders = implode(',', array_fill(0, count($productIds), '?'));
            $varStmt = $this->pdo->prepare("
                SELECT product_id, size, color_name, color_hex, stock_qty
                FROM product_variants
                WHERE product_id IN ($placeholders) AND is_active = 1
                ORDER BY id ASC
            ");
            $varStmt->execute($productIds);
            $variants = $varStmt->fetchAll();

            $metaByProduct = [];
            foreach ($variants as $v) {
                $pid = (int) $v['product_id'];
                $metaByProduct[$pid]['sizes'][$v['size']] = true;
                $metaByProduct[$pid]['colors'][$v['color_name']] = $v['color_hex'];
            }

            foreach ($products as &$product) {
                $pid = (int) $product['id'];
                $product['available_sizes'] = array_keys($metaByProduct[$pid]['sizes'] ?? []);
                $colors = [];
                foreach ($metaByProduct[$pid]['colors'] ?? [] as $cName => $cHex) {
                    $colors[] = ['name' => $cName, 'hex' => $cHex];
                }
                $product['available_colors'] = $colors;
            }
            unset($product);
        }

        Response::ok([
            'products' => $products,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => (int) ceil($total / $perPage),
            ],
        ]);
    }

    public function show(Request $request, array $params): void
    {
        $slug = trim((string) ($params['slug'] ?? ''));
        if ($slug === '') {
            throw new ApiException('Product slug is required.', 400);
        }

        $stmt = $this->pdo->prepare("
            SELECT
                p.id,
                p.category_id,
                c.name AS category_name,
                c.slug AS category_slug,
                p.name,
                p.slug,
                p.description,
                p.material_care,
                p.fit_type,
                p.base_price,
                p.created_at
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            WHERE p.slug = :slug AND p.status = 'active'
            LIMIT 1
        ");
        $stmt->execute(['slug' => $slug]);
        $product = $stmt->fetch();

        if ($product === false) {
            throw new ApiException('Product not found.', 404);
        }

        $productId = (int) $product['id'];

        $imgStmt = $this->pdo->prepare('
            SELECT id, variant_id, image_url, alt_text, is_primary, sort_order
            FROM product_images
            WHERE product_id = :product_id
            ORDER BY is_primary DESC, sort_order ASC, id ASC
        ');
        $imgStmt->execute(['product_id' => $productId]);
        $product['images'] = $imgStmt->fetchAll();

        $varStmt = $this->pdo->prepare('
            SELECT
                id,
                sku,
                size,
                color_name,
                color_hex,
                price_override,
                COALESCE(price_override, :base_price) AS effective_price,
                stock_qty,
                low_stock_threshold
            FROM product_variants
            WHERE product_id = :product_id AND is_active = 1
            ORDER BY id ASC
        ');
        $varStmt->execute([
            'base_price' => $product['base_price'],
            'product_id' => $productId,
        ]);
        $product['variants'] = $varStmt->fetchAll();

        Response::ok(['product' => $product]);
    }
}
