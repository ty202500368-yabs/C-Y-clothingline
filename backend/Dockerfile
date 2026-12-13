FROM php:8.3-apache

# Enable PDO MySQL driver and Apache mod_rewrite for clean REST API routing
RUN docker-php-ext-install pdo_mysql \
    && a2enmod rewrite headers

# Point Apache DocumentRoot to /var/www/html/public and allow .htaccess overrides
RUN sed -ri -e 's!/var/www/html!/var/www/html/public!g' /etc/apache2/sites-available/*.conf \
    && sed -ri -e 's!/var/www/!/var/www/html/public!g' /etc/apache2/apache2.conf /etc/apache2/conf-available/*.conf \
    && printf '<Directory /var/www/html/public>\n\tOptions -Indexes +FollowSymLinks\n\tAllowOverride All\n\tRequire all granted\n</Directory>\n' > /etc/apache2/conf-available/cy-public.conf \
    && a2enconf cy-public

# Match ImageUploadService 5 MB limit (PHP default upload_max_filesize is 2M)
RUN printf 'upload_max_filesize = 8M\npost_max_size = 10M\n' > /usr/local/etc/php/conf.d/uploads.ini

WORKDIR /var/www/html
COPY . /var/www/html/

RUN mkdir -p /var/www/html/public/uploads/products /var/www/html/public/uploads/hero /var/www/html/storage \
    && chown -R www-data:www-data /var/www/html/public/uploads /var/www/html/storage \
    && chmod -R 775 /var/www/html/public/uploads /var/www/html/storage

EXPOSE 8000

# Render injects $PORT at runtime; bind Apache to 0.0.0.0:$PORT
CMD ["sh", "-c", "PORT=${PORT:-8000}; sed -ri \"s/^Listen [0-9]+/Listen ${PORT}/\" /etc/apache2/ports.conf && sed -ri \"s/<VirtualHost \\*:[0-9]+>/<VirtualHost *:${PORT}>/\" /etc/apache2/sites-available/000-default.conf && exec apache2-foreground"]
