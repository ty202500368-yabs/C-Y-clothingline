<?php

declare(strict_types=1);

namespace App\Services;

use App\Http\ApiException;

final class Mailer
{
    public function __construct(
        private readonly array $mailConfig,
        private readonly string $logPath,
        private readonly bool $debug
    ) {
    }

    /**
     * Sends an email via SMTP (e.g. Gmail SMTP) or logs it in dev when SMTP credentials are empty.
     *
     * @return 'smtp'|'log'
     */
    public function send(string $toEmail, string $subject, string $textBody): string
    {
        $username = trim((string) ($this->mailConfig['username'] ?? ''));
        $password = (string) ($this->mailConfig['password'] ?? '');

        if ($username === '' || $password === '') {
            if (!$this->debug) {
                throw new ApiException('Email delivery is not configured on the server.', 503);
            }

            $dir = dirname($this->logPath);
            if (!is_dir($dir)) {
                @mkdir($dir, 0775, true);
            }
            $entry = sprintf(
                "[%s] TO: %s | SUBJECT: %s\n%s\n%s\n",
                date(DATE_ATOM),
                $toEmail,
                $subject,
                $textBody,
                str_repeat('-', 60)
            );
            file_put_contents($this->logPath, $entry, FILE_APPEND);
            return 'log';
        }

        $this->sendSmtp($toEmail, $subject, $textBody, $username, $password);
        return 'smtp';
    }

    private function sendSmtp(
        string $toEmail,
        string $subject,
        string $textBody,
        string $username,
        string $password
    ): void {
        $host = (string) ($this->mailConfig['host'] ?? 'smtp.gmail.com');
        $port = (int) ($this->mailConfig['port'] ?? 465);
        $encryption = strtolower((string) ($this->mailConfig['encryption'] ?? 'ssl'));
        $fromName = (string) ($this->mailConfig['from_name'] ?? 'C&Y ClothingLine');

        $remote = ($encryption === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port;
        $socket = @stream_socket_client($remote, $errno, $errstr, 12);
        if (!is_resource($socket)) {
            throw new ApiException("SMTP connection failed: $errstr ($errno)", 502);
        }

        stream_set_timeout($socket, 12);

        try {
            $this->expectCode($socket, 220);
            $this->command($socket, 'EHLO localhost', 250);

            if ($encryption === 'tls') {
                $this->command($socket, 'STARTTLS', 220);
                if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                    throw new ApiException('Failed to negotiate STARTTLS with SMTP server.', 502);
                }
                $this->command($socket, 'EHLO localhost', 250);
            }

            $this->command($socket, 'AUTH LOGIN', 334);
            $this->command($socket, base64_encode($username), 334);
            $this->command($socket, base64_encode($password), 235);

            $this->command($socket, 'MAIL FROM:<' . $username . '>', 250);
            $this->command($socket, 'RCPT TO:<' . $toEmail . '>', 250);
            $this->command($socket, 'DATA', 354);

            $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
            $headers = [
                'Date: ' . date(DATE_RFC2822),
                sprintf('From: "%s" <%s>', str_replace('"', '', $fromName), $username),
                'To: <' . $toEmail . '>',
                'Subject: ' . $encodedSubject,
                'MIME-Version: 1.0',
                'Content-Type: text/plain; charset=UTF-8',
                'Content-Transfer-Encoding: 8bit',
            ];

            // Dot-stuff lines beginning with '.' per RFC 5321
            $safeBody = preg_replace('/^\./m', '..', str_replace(["\r\n", "\r"], "\n", $textBody)) ?? $textBody;
            $payload = implode("\r\n", $headers) . "\r\n\r\n" . str_replace("\n", "\r\n", $safeBody) . "\r\n.";

            $this->command($socket, $payload, 250);
            $this->command($socket, 'QUIT', 221);
        } finally {
            fclose($socket);
        }
    }

    private function command($socket, string $cmd, int $expectedCode): void
    {
        fwrite($socket, $cmd . "\r\n");
        $this->expectCode($socket, $expectedCode);
    }

    private function expectCode($socket, int $expectedCode): void
    {
        $response = '';
        while (($line = fgets($socket, 515)) !== false) {
            $response .= $line;
            if (strlen($line) < 4 || $line[3] === ' ') {
                break;
            }
        }

        $code = (int) substr($response, 0, 3);
        if ($code !== $expectedCode) {
            throw new ApiException("SMTP error (expected $expectedCode, got $code): " . trim($response), 502);
        }
    }
}
