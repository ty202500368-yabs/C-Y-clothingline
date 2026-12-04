<?php

declare(strict_types=1);

namespace App\Services;

use PDO;
use Throwable;

final class StoreSettingsService
{
    public const HERO_BANNER_KEY = 'hero_banner_url';

    private bool $tableEnsured = false;

    public function __construct(private readonly PDO $pdo)
    {
    }

    public function ensureTable(): void
    {
        if ($this->tableEnsured) {
            return;
        }

        $this->pdo->exec('
            CREATE TABLE IF NOT EXISTS store_settings (
                setting_key VARCHAR(80) NOT NULL,
                setting_value TEXT NULL,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (setting_key)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ');

        $this->tableEnsured = true;
    }

    public function getHeroBannerUrl(): ?string
    {
        $this->ensureTable();

        $stmt = $this->pdo->prepare('
            SELECT setting_value
            FROM store_settings
            WHERE setting_key = :key
            LIMIT 1
        ');
        $stmt->execute(['key' => self::HERO_BANNER_KEY]);
        $value = $stmt->fetchColumn();

        if (!is_string($value) || trim($value) === '') {
            return null;
        }

        return trim($value);
    }

    public function setHeroBannerUrl(?string $url): void
    {
        $this->ensureTable();

        if ($url === null || trim($url) === '') {
            $del = $this->pdo->prepare('DELETE FROM store_settings WHERE setting_key = :key');
            $del->execute(['key' => self::HERO_BANNER_KEY]);
            return;
        }

        $stmt = $this->pdo->prepare('
            INSERT INTO store_settings (setting_key, setting_value)
            VALUES (:key, :val)
            ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
        ');
        $stmt->execute([
            'key' => self::HERO_BANNER_KEY,
            'val' => trim($url),
        ]);
    }

    public function replaceHeroBanner(mixed $file): string
    {
        $previousUrl = $this->getHeroBannerUrl();
        $stored = ImageUploadService::storeUploadedImage($file, 'hero', 'hero');

        try {
            $this->setHeroBannerUrl($stored['url']);
        } catch (Throwable $e) {
            if (is_file($stored['path'])) {
                @unlink($stored['path']);
            }
            throw $e;
        }

        if ($previousUrl !== null && $previousUrl !== $stored['url']) {
            ImageUploadService::deleteLocalUpload($previousUrl, 'hero');
        }

        return $stored['url'];
    }

    public function clearHeroBanner(): void
    {
        $previousUrl = $this->getHeroBannerUrl();
        $this->setHeroBannerUrl(null);
        ImageUploadService::deleteLocalUpload($previousUrl, 'hero');
    }
}
