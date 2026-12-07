FROM node:24-bookworm-slim AS mobile-build
WORKDIR /build
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/index.html mobile/tsconfig.json mobile/vite.config.ts ./
COPY mobile/public/ ./public/
COPY mobile/src/ ./src/
RUN npm run build

FROM php:8.3-apache

RUN docker-php-ext-install pdo_mysql && a2enmod rewrite
COPY infra/apache-railway.conf /etc/apache2/sites-available/000-default.conf
COPY web/ /var/www/html/
COPY --from=mobile-build /build/dist/ /var/www/html/mobile/
COPY api/public/index.php /var/www/html/_api.php
COPY api/src/ /var/www/src/

EXPOSE 80
