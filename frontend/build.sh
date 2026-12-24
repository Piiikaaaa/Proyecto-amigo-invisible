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

# Supabase Auth (cuentas). La clave PUBLISHABLE es pública por diseño; la SECRETA nunca va aquí.
: "${SUPABASE_URL:?Define SUPABASE_URL (p. ej. https://xxxx.supabase.co)}"
: "${SUPABASE_PUBLISHABLE_KEY:?Define SUPABASE_PUBLISHABLE_KEY (sb_publishable_... o la anon key)}"
SUPABASE_URL="${SUPABASE_URL%/}"
if ! printf '%s' "$SUPABASE_URL" | grep -Eq '^(https://[A-Za-z0-9.-]+|http://localhost(:[0-9]+)?)$'; then
  echo "SUPABASE_URL no es válida: $SUPABASE_URL" >&2
  exit 1
fi
case "$SUPABASE_PUBLISHABLE_KEY" in
  sb_secret_*) echo "¡Eso es la clave SECRETA! Usa la publishable (sb_publishable_...)." >&2; exit 1 ;;
esac
if ! printf '%s' "$SUPABASE_PUBLISHABLE_KEY" | grep -Eq '^[A-Za-z0-9._-]+$'; then
  echo "SUPABASE_PUBLISHABLE_KEY contiene caracteres no válidos" >&2
  exit 1
fi

rm -rf dist
mkdir -p dist
cp -r index.html privacidad.html condiciones.html favicon.svg css js dist/
printf 'window.AMIGO_API_URL = "%s";\nwindow.AMIGO_SUPABASE_URL = "%s";\nwindow.AMIGO_SUPABASE_KEY = "%s";\n' "$API_URL" "$SUPABASE_URL" "$SUPABASE_PUBLISHABLE_KEY" > dist/config.js

# Content-Security-Policy: solo permite hablar con el propio sitio y con el backend.
CSP="default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: $SUPABASE_URL https://lh3.googleusercontent.com; connect-src 'self' $API_URL $SUPABASE_URL; base-uri 'none'; form-action 'none'"
sed "s|<!--CSP-->|<meta http-equiv=\"Content-Security-Policy\" content=\"$CSP\">|" index.html > dist/index.html

echo "dist/ listo (API: $API_URL)"
