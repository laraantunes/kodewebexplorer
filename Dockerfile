FROM php:8.2-apache

# Habilitar mod_rewrite do Apache
RUN a2enmod rewrite headers

# The official image ignores .htaccess (AllowOverride None); the app relies on it to keep
# .env, .key, data/ and connections/ from being served.
RUN sed -i '/<Directory \/var\/www\/>/,/<\/Directory>/ s/AllowOverride None/AllowOverride All/' /etc/apache2/apache2.conf

# Instalar dependências necessárias para a Auto-Atualização (cURL e ZIP), Terminal
# e miniaturas de fotos (GD com JPEG/PNG/WebP e EXIF para a orientação das fotos do celular)
RUN apt-get update && apt-get install -y \
    libzip-dev \
    libjpeg62-turbo-dev \
    libpng-dev \
    libwebp-dev \
    libfreetype6-dev \
    unzip \
    nano \
    procps \
    && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
    && docker-php-ext-install zip gd exif \
    && rm -rf /var/lib/apt/lists/*

# Miniaturas de vídeos: build com --build-arg WITH_FFMPEG=1 (a imagem fica ~100 MB maior)
ARG WITH_FFMPEG=0
RUN if [ "$WITH_FFMPEG" = "1" ]; then \
        apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*; \
    fi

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
