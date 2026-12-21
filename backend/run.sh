#!/usr/bin/env sh
# Compila y arranca la API en local (solo necesita un JDK 17+). Escucha en http://localhost:8080
# Para desarrollo: guarda los datos en un fichero y permite al frontend local (puerto 5173).
set -e
cd "$(dirname "$0")"
rm -rf out && mkdir -p out
javac --release 17 -d out src/main/java/amigo/*.java
export CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:5173}"
exec java -cp out amigo.Main
