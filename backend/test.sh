#!/usr/bin/env sh
# Compila y ejecuta los tests (solo necesita un JDK 17+).
set -e
cd "$(dirname "$0")"
rm -rf out-test && mkdir -p out-test
javac --release 17 -d out-test src/main/java/amigo/*.java src/test/java/amigo/*.java
java -cp out-test amigo.SelfTest
java -cp out-test amigo.AuthTest
rm -rf out-test
