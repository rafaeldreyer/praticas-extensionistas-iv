FROM php:8.3-apache

RUN docker-php-ext-install pdo_mysql && a2enmod rewrite
COPY infra/apache-railway.conf /etc/apache2/sites-available/000-default.conf
COPY web/ /var/www/html/
COPY api/public/index.php /var/www/html/_api.php
COPY api/src/ /var/www/src/

EXPOSE 80
