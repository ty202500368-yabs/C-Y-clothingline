<?php

declare(strict_types=1);

namespace App\Services;

use App\Http\ApiException;

final class ImageUploadService
{
    private const MAX_BYTES = 5 * 1024 * 1024;
    private const ALLOWED_MIME_TYPES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    /**
     * Validates an uploaded image and moves it into backend/public/uploads/<subdir>.
     *
     * @return array{url: string, path: string}
     */
    public static function storeUploadedImage(mixed $file, string $subdir, string $filenamePrefix): array
    {
        if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            throw new ApiException('A valid image file is required.', 422);
        }

        if ((int) ($file['size'] ?? 0) > self::MAX_BYTES) {
            throw new ApiException('Image exceeds the 5 MB upload limit.', 422);
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string) $finfo->file((string) $file['tmp_name']);
        if (!isset(self::ALLOWED_MIME_TYPES[$mime])) {
            throw new ApiException('Only JPG, PNG, and WebP images are supported.', 422);
        }

        $safeSubdir = trim($subdir, '/');
        $uploadDir = dirname(__DIR__, 2) . '/public/uploads/' . $safeSubdir;
        if (!is_dir($uploadDir) && !mkdir($uploadDir, 0775, true) && !is_dir($uploadDir)) {
            throw new ApiException('Failed to create uploads directory.', 500);
        }

        $filename = sprintf('%s_%s.%s', $filenamePrefix, bin2hex(random_bytes(8)), self::ALLOWED_MIME_TYPES[$mime]);
        $targetPath = $uploadDir . '/' . $filename;
        if (!move_uploaded_file((string) $file['tmp_name'], $targetPath)) {
            throw new ApiException('Failed to store uploaded image.', 500);
        }

        return [
            'url' => '/uploads/' . $safeSubdir . '/' . $filename,
            'path' => $targetPath,
        ];
    }

    /**
     * Deletes a local uploaded file if its URL points inside /uploads/<subdir>/.
     */
    public static function deleteLocalUpload(?string $url, string $subdir): void
    {
        $safeSubdir = trim($subdir, '/');
        $prefix = '/uploads/' . $safeSubdir . '/';
        if (!is_string($url) || !str_starts_with($url, $prefix)) {
            return;
        }

        $filename = basename($url);
        if ($filename === '' || $filename === '.' || $filename === '..') {
            return;
        }

        $path = dirname(__DIR__, 2) . '/public/uploads/' . $safeSubdir . '/' . $filename;
        if (is_file($path)) {
            @unlink($path);
        }
    }
}
