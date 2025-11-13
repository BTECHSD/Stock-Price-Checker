FROM php:8.2-apache

# Install MongoDB PHP extension
RUN apt-get update && apt-get install -y \
    libssl-dev pkg-config && \
    #pecl install mongodb && \
    docker-php-ext-enable mongodb && \
    a2enmod rewrite

WORKDIR /var/www/html
