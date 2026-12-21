#!/usr/bin/env sh
# Genera dist/ listo para publicar como Static Site (Render).
# Requiere la variable API_URL con la URL pública del backend, p. ej. https://amigo-invisible-api.onrender.com
set -eu
cd "$(dirname "$0")"

: "${API_URL:?Define la variable API_URL con la URL del backend (p. ej. https://amigo-invisible-api.onrender.com)}"
API_URL="${API_URL%/}"

# Solo caracteres seguros: el valor acaba dentro de un fichero JS y de una cabecera CSP.
if ! printf '%s' "$API_URL" | grep -Eq '^https?://[A-Za-z0-9._:-]+(/[A-Za-z0-9._~/-]*)?$'; then
  echo "API_URL no es una URL válida: $API_URL" >&2
  exit 1
fi

rm -rf dist
mkdir -p dist
cp -r index.html favicon.svg css js dist/
printf 'window.AMIGO_API_URL = "%s";\n' "$API_URL" > dist/config.js

# Content-Security-Policy: solo permite hablar con el propio sitio y con el backend.
CSP="default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' $API_URL; base-uri 'none'; form-action 'none'"
sed "s|<!--CSP-->|<meta http-equiv=\"Content-Security-Policy\" content=\"$CSP\">|" index.html > dist/index.html

echo "dist/ listo (API: $API_URL)"
