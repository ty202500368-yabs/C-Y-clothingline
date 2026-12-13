<?php

declare(strict_types=1);

final class Database
{
    private static ?PDO $instance = null;

    /**
     * Returns a shared PDO instance configured with strict error & prepare modes.
     */
    public static function connection(array $dbConfig): PDO
    {
        if (self::$instance instanceof PDO) {
            return self::$instance;
        }

        $dsn = sprintf(
            'mysql:host=%s;port=%s;dbname=%s;charset=%s',
            $dbConfig['host'],
            $dbConfig['port'],
            $dbConfig['name'],
            $dbConfig['charset']
        );

        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ];

        $sslCa = trim((string) ($dbConfig['ssl_ca'] ?? ''));
        $sslCaPem = trim((string) ($dbConfig['ssl_ca_pem'] ?? ''));
        $sslMode = strtolower(trim((string) ($dbConfig['ssl_mode'] ?? '')));

        if ($sslCa === '' && $sslCaPem !== '') {
            $pemContent = str_contains($sslCaPem, 'BEGIN CERTIFICATE')
                ? str_replace('\n', "\n", $sslCaPem)
                : (base64_decode($sslCaPem, true) ?: '');
            if ($pemContent !== '') {
                $tmpCaPath = sys_get_temp_dir() . '/cy_db_ca.pem';
                if (!is_file($tmpCaPath) || file_get_contents($tmpCaPath) !== $pemContent) {
                    file_put_contents($tmpCaPath, $pemContent);
                }
                $sslCa = $tmpCaPath;
            }
        }

        if ($sslCa === '' && ($sslMode === 'required' || $sslMode === 'require')) {
            $candidates = [
                '/etc/ssl/certs/ca-certificates.crt',
                '/etc/pki/tls/certs/ca-bundle.crt',
                '/etc/ssl/cert.pem',
                'C:/xampp/apache/bin/curl-ca-bundle.crt',
            ];
            if (function_exists('openssl_get_cert_locations')) {
                $locs = openssl_get_cert_locations();
                if (!empty($locs['default_cert_file'])) {
                    array_unshift($candidates, (string) $locs['default_cert_file']);
                }
            }
            foreach ($candidates as $candidate) {
                if ($candidate !== '' && is_file($candidate)) {
                    $sslCa = $candidate;
                    break;
                }
            }
        }

        if ($sslCa !== '' && defined('PDO::MYSQL_ATTR_SSL_CA')) {
            $options[PDO::MYSQL_ATTR_SSL_CA] = $sslCa;
            if (defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
                $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = (bool) ($dbConfig['ssl_verify'] ?? true);
            }
        } elseif (($sslMode === 'required' || $sslMode === 'require') && defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
            $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = false;
        }

        self::$instance = new PDO($dsn, $dbConfig['user'], $dbConfig['pass'], $options);

        return self::$instance;
    }
}
