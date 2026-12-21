@echo off
REM Compila y arranca la API en local (solo necesita un JDK 17+). Escucha en http://localhost:8080
cd /d "%~dp0"
if exist out rmdir /s /q out
mkdir out
dir /s /b src\main\java\*.java > sources.txt
javac --release 17 -d out @sources.txt
del sources.txt
if "%CORS_ORIGINS%"=="" set CORS_ORIGINS=http://localhost:5173
java -cp out amigo.Main
