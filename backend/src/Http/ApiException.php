<?php

declare(strict_types=1);

namespace App\Http;

use RuntimeException;

final class ApiException extends RuntimeException
{
    public function __construct(
        string $message,
        public readonly int $statusCode = 400,
        public readonly array $errors = []
    ) {
        parent::__construct($message, $statusCode);
    }
}
