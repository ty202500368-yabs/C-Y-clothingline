<?php

declare(strict_types=1);

namespace App\Http;

final class Request
{
    public readonly string $method;
    public readonly string $path;
    /** @var array<string, mixed> */
    public readonly array $query;
    /** @var array<string, mixed> */
    public readonly array $body;
    /** @var array<string, string> */
    public readonly array $headers;

    private function __construct(
        string $method,
        string $path,
        array $query,
        array $body,
        array $headers
    ) {
        $this->method = $method;
        $this->path = $path;
        $this->query = $query;
        $this->body = $body;
        $this->headers = $headers;
    }

    public static function capture(): self
    {
        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $uri = $_SERVER['REQUEST_URI'] ?? '/';
        $rawPath = parse_url($uri, PHP_URL_PATH) ?: '/';

        // Strip script base directory only when SCRIPT_NAME points to index.php (e.g. XAMPP htdocs)
        $scriptName = str_replace('\\', '/', $_SERVER['SCRIPT_NAME'] ?? '');
        if (str_ends_with($scriptName, '/index.php')) {
            $scriptDir = rtrim(dirname($scriptName), '/');
            if ($scriptDir !== '' && $scriptDir !== '/' && str_starts_with($rawPath, $scriptDir)) {
                $rawPath = substr($rawPath, strlen($scriptDir)) ?: '/';
            }
        }

        $path = '/' . trim($rawPath, '/');
        if ($path !== '/') {
            $path = rtrim($path, '/');
        }

        $rawBody = file_get_contents('php://input');
        $decoded = [];
        if (is_string($rawBody) && trim($rawBody) !== '') {
            $json = json_decode($rawBody, true);
            if (is_array($json)) {
                $decoded = $json;
            }
        }

        return new self(
            $method,
            $path,
            $_GET ?? [],
            $decoded,
            self::extractHeaders()
        );
    }

    public function header(string $name): ?string
    {
        $key = strtolower($name);
        return $this->headers[$key] ?? null;
    }

    public function bearerToken(): ?string
    {
        $auth = $this->header('authorization');
        if ($auth === null) {
            return null;
        }
        if (preg_match('/^Bearer\s+(.+)$/i', trim($auth), $matches) === 1) {
            return trim($matches[1]);
        }
        return null;
    }

    public function guestToken(): ?string
    {
        $token = $this->header('x-guest-token');
        if ($token === null) {
            return null;
        }
        $trimmed = trim($token);
        if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $trimmed) === 1) {
            return strtolower($trimmed);
        }
        return null;
    }

    /**
     * @return array<string, string>
     */
    private static function extractHeaders(): array
    {
        $headers = [];
        if (function_exists('getallheaders')) {
            foreach (getallheaders() as $k => $v) {
                $headers[strtolower((string) $k)] = (string) $v;
            }
        }

        foreach ($_SERVER as $key => $value) {
            if (str_starts_with($key, 'HTTP_')) {
                $name = strtolower(str_replace('_', '-', substr($key, 5)));
                $headers[$name] ??= (string) $value;
            }
        }

        if (!isset($headers['authorization']) && isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
            $headers['authorization'] = (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
        }

        return $headers;
    }
}
