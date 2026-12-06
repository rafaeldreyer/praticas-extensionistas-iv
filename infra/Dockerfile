FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql && a2enmod rewrite
COPY infra/apache.conf /etc/apache2/sites-available/000-default.conf
COPY api/public/ /var/www/html/
COPY api/src/ /var/www/src/
