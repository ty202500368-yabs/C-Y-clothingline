<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Http\Request;
use App\Http\Response;
use PDO;

final class CategoryController
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function index(Request $request): void
    {
        $stmt = $this->pdo->query('
            SELECT id, parent_id, name, slug, description, sort_order
            FROM categories
            WHERE is_active = 1
            ORDER BY sort_order ASC, name ASC
        ');
        $categories = $stmt->fetchAll();

        Response::ok(['categories' => $categories]);
    }
}
