FROM php:8.2-apache

# Habilitar mod_rewrite do Apache
RUN a2enmod rewrite headers

# The official image ignores .htaccess (AllowOverride None); the app relies on it to keep
# .env, .key, data/ and connections/ from being served.
RUN sed -i '/<Directory \/var\/www\/>/,/<\/Directory>/ s/AllowOverride None/AllowOverride All/' /etc/apache2/apache2.conf

# Instalar dependências necessárias para a Auto-Atualização (cURL e ZIP) e Terminal
RUN apt-get update && apt-get install -y \
    libzip-dev \
    unzip \
    nano \
    procps \
    && docker-php-ext-install zip

# Permitir passagem de UID e GID do host no momento do build (útil para mapeamento de volumes no Linux)
ARG PUID=33
ARG PGID=33
RUN usermod -u ${PUID} www-data && groupmod -g ${PGID} www-data

# Configurar o diretório de trabalho
WORKDIR /var/www/html

# Copiar os arquivos do projeto para o container
COPY . /var/www/html/

# Ajustar permissões
RUN chown -R www-data:www-data /var/www/html \
    && chmod -R 755 /var/www/html

# Expor a porta 80
EXPOSE 80
