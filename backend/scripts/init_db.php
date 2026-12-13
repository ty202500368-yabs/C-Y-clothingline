<?php

declare(strict_types=1);

/**
 * CLI-only helper to initialize a remote/cloud MySQL database (schema + optional seed)
 * using backend/.env or environment variables.
 *
 * Usage:
 *   php backend/scripts/init_db.php
 *   php backend/scripts/init_db.php --seed
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Forbidden\n");
}

$backendRoot = dirname(__DIR__);
$repoRoot = dirname($backendRoot);

$config = require $backendRoot . '/config/config.php';
require_once $backendRoot . '/config/database.php';

$seed = in_array('--seed', $argv ?? [], true);

$schemaPath = $repoRoot . '/database/schema.sql';
$seedPath = $repoRoot . '/database/seed.sql';

if (!is_file($schemaPath)) {
    fwrite(STDERR, "Schema file not found at: {$schemaPath}\n");
    exit(1);
}

/**
 * Removes CREATE DATABASE / USE statements so SQL runs inside the pre-provisioned cloud DB_NAME.
 */
function stripDatabaseSelection(string $sql): string
{
    $sql = preg_replace('/^\s*CREATE\s+DATABASE\b.*?;\s*$/ims', '', $sql) ?? $sql;
    $sql = preg_replace('/^\s*USE\s+[`a-zA-Z0-9_]+`?\s*;\s*$/im', '', $sql) ?? $sql;
    return $sql;
}

/**
 * Splits a SQL script on statement-terminating semicolons after stripping line comments.
 *
 * @return array<int, string>
 */
function splitStatements(string $sql): array
{
    $lines = preg_split('/\R/', $sql) ?: [];
    $cleanLines = [];
    foreach ($lines as $line) {
        if (preg_match('/^\s*--/', $line) === 1) {
            continue;
        }
        $cleanLines[] = $line;
    }

    $parts = explode(';', implode("\n", $cleanLines));
    $statements = [];
    foreach ($parts as $part) {
        $trimmed = trim($part);
        if ($trimmed !== '') {
            $statements[] = $trimmed;
        }
    }
    return $statements;
}

try {
    $pdo = Database::connection($config['db']);
    fwrite(STDOUT, sprintf("Connected to %s:%s/%s\n", $config['db']['host'], $config['db']['port'], $config['db']['name']));

    $schemaSql = stripDatabaseSelection((string) file_get_contents($schemaPath));
    $schemaStatements = splitStatements($schemaSql);
    foreach ($schemaStatements as $stmt) {
        $pdo->exec($stmt);
    }
    fwrite(STDOUT, sprintf("Applied schema.sql (%d statements).\n", count($schemaStatements)));

    if ($seed) {
        if (!is_file($seedPath)) {
            fwrite(STDERR, "Seed file not found at: {$seedPath}\n");
            exit(1);
        }
        $seedSql = stripDatabaseSelection((string) file_get_contents($seedPath));
        $seedStatements = splitStatements($seedSql);
        foreach ($seedStatements as $stmt) {
            $pdo->exec($stmt);
        }
        fwrite(STDOUT, sprintf("Applied seed.sql (%d statements).\n", count($seedStatements)));
    }

    fwrite(STDOUT, "Database initialization complete.\n");
} catch (Throwable $e) {
    fwrite(STDERR, "Database initialization failed: " . $e->getMessage() . "\n");
    exit(1);
}
