@echo off
setlocal EnableExtensions DisableDelayedExpansion
title ProjectSOA - Persiapan
rem Simpan file ini sejajar dengan folder js dan laravel. Windows/Laragon.
rem Aktifkan MySQL di Laragon sebelum menjalankan file ini.
rem node_modules adalah dependency; server API dijalankan lewat npm run dev.
set "SOA_ROOT=%~dp0"

echo.
echo ========================================
echo   ProjectSOA - Jalankan JS dan Laravel
echo ========================================
echo.

if not exist "%SOA_ROOT%js\package.json" goto wrong_folder
if not exist "%SOA_ROOT%laravel\artisan" goto wrong_folder

rem Use runtimes already on PATH; try standard Laragon folders if necessary.
where node.exe >nul 2>nul
if errorlevel 1 call :find_laragon_node
where node.exe >nul 2>nul
if errorlevel 1 goto missing_node
where npm.cmd >nul 2>nul
if errorlevel 1 goto missing_node

where php.exe >nul 2>nul
if errorlevel 1 call :find_laragon_php
where php.exe >nul 2>nul
if errorlevel 1 goto missing_php

node -e "const major=Number(process.versions.node.split('.')[0]);if(major<24){console.error('Gunakan Node.js 24 atau lebih baru. Versi aktif: '+process.version);process.exit(1)}if(major!==24)console.warn('[INFO] Node aktif '+process.version+'. Versi yang sudah diuji untuk proyek ini adalah 24.x.')"
if errorlevel 1 goto failed
php -r "exit(PHP_VERSION_ID >= 80300 ? 0 : 1);"
if errorlevel 1 goto old_php

rem --setup: only for a local database; keep existing configuration.
if /i not "%~1"=="--setup" goto env_ready
if not exist "%SOA_ROOT%js\.env" copy /y "%SOA_ROOT%js\.env.example" "%SOA_ROOT%js\.env" >nul
if not exist "%SOA_ROOT%laravel\.env" copy /y "%SOA_ROOT%laravel\.env.example" "%SOA_ROOT%laravel\.env" >nul
:env_ready
if not exist "%SOA_ROOT%js\.env" goto missing_env
if not exist "%SOA_ROOT%laravel\.env" goto missing_env

echo [1/3] Memeriksa node_modules backend...
pushd "%SOA_ROOT%js"
if errorlevel 1 goto failed
node -e "for(const name of Object.keys(require('./package.json').dependencies||{})){require.resolve(name)}" >nul 2>nul
if not errorlevel 1 goto node_ready
echo Dependency belum lengkap. Memasang dependency JS...
if exist "package-lock.json" goto install_node_ci
call npm.cmd install
goto after_node_install

:install_node_ci
call npm.cmd ci

:after_node_install
if errorlevel 1 goto node_install_failed
node -e "for(const name of Object.keys(require('./package.json').dependencies||{})){require.resolve(name)}" >nul 2>nul
if errorlevel 1 goto node_install_failed

:node_ready
popd

echo [2/3] Memeriksa dependency Laravel...
if exist "%SOA_ROOT%laravel\vendor\autoload.php" goto laravel_ready
where composer >nul 2>nul
if errorlevel 1 goto missing_composer
pushd "%SOA_ROOT%laravel"
if errorlevel 1 goto failed
call composer install --no-interaction --prefer-dist
if errorlevel 1 goto composer_install_failed
if not exist "vendor\autoload.php" goto composer_install_failed
popd

:laravel_ready
pushd "%SOA_ROOT%laravel"
if errorlevel 1 goto failed
php -r "require 'vendor/autoload.php'; Dotenv\Dotenv::createImmutable(getcwd())->safeLoad(); exit(empty($_ENV['APP_KEY']) ? 1 : 0);"
if not errorlevel 1 goto app_key_ready
php artisan key:generate --force
if errorlevel 1 goto key_generation_failed
:app_key_ready
php artisan config:clear
if errorlevel 1 goto key_generation_failed
popd
rem Check the same API port that the JS application reads from js/.env.
pushd "%SOA_ROOT%js"
if errorlevel 1 goto failed
node -e "require('dotenv').config({quiet:true});const net=require('node:net');const ports=[Number(process.env.PORT||3001),8000];if(!Number.isInteger(ports[0])||ports[0]<1||ports[0]>65535||ports[0]===8000){console.error('PORT backend harus valid dan berbeda dari port Laravel 8000.');process.exit(1)}for(const port of ports){const server=net.createServer();server.once('error',error=>{console.error('Port '+port+' tidak tersedia ('+error.code+'). Hentikan server lama atau periksa konfigurasi port.');process.exitCode=1});server.listen(port,'127.0.0.1',()=>server.close())}"
if errorlevel 1 goto port_check_failed
popd

if /i not "%~1"=="--setup" goto start_servers
pushd "%SOA_ROOT%js"
if errorlevel 1 goto failed
node -e "const fs=require('node:fs'),env=require('dotenv');env.config();const laravel=env.parse(fs.readFileSync('../laravel/.env'));if(process.env.NODE_ENV!=='development'||(process.env.MIDTRANS_ENVIRONMENT||'sandbox')!=='sandbox'||(process.env.APP_ENV||laravel.APP_ENV)!=='local'){console.error('--setup hanya untuk development, Laravel local, dan Midtrans sandbox.');process.exit(1)}"
if errorlevel 1 goto setup_failed
call npm.cmd run auth:keys
if errorlevel 1 goto setup_failed
call npm.cmd run db:migrate
if errorlevel 1 goto setup_failed
call npm.cmd run db:seed:tokens
if errorlevel 1 goto setup_failed
node -e "const fs=require('node:fs');process.exit(require('dotenv').parse(fs.readFileSync('../laravel/.env')).APP_KEY?0:1)"
if errorlevel 1 goto generate_app_key
popd
goto clear_laravel

:generate_app_key
popd
pushd "%SOA_ROOT%laravel"
if errorlevel 1 goto failed
php artisan key:generate
if errorlevel 1 goto setup_failed
popd
:clear_laravel
pushd "%SOA_ROOT%laravel"
if errorlevel 1 goto failed
php artisan optimize:clear
if errorlevel 1 goto setup_failed
popd
goto start_servers

:setup_failed
popd
echo [GAGAL] Setup lokal terhenti. Periksa konfigurasi DB di js\.env dan pesan di atas.
goto failed

:start_servers
echo [3/3] Membuka dua terminal server...
echo Tutup server dengan Ctrl+C di masing-masing terminal.
echo Buka aplikasi: http://127.0.0.1:8000
echo.
start "ProjectSOA - JS API" /D "%SOA_ROOT%js" "%ComSpec%" /d /k "npm.cmd run dev"
if errorlevel 1 goto failed
start "ProjectSOA - Laravel 8000" /D "%SOA_ROOT%laravel" "%ComSpec%" /d /k "php artisan serve --host=127.0.0.1 --port=8000"
if errorlevel 1 goto failed
exit /b 0

:find_laragon_node
set "SOA_NODE_DIR="
for %%R in ("%SOA_ROOT%..\.." "%~d0\laragon" "C:\laragon") do (
    for /d %%P in ("%%~fR\bin\nodejs\*") do (
        if exist "%%~fP\node.exe" if exist "%%~fP\npm.cmd" set "SOA_NODE_DIR=%%~fP"
    )
)
if defined SOA_NODE_DIR set "PATH=%SOA_NODE_DIR%;%PATH%"
exit /b 0

:find_laragon_php
set "SOA_PHP_DIR="
for %%R in ("%SOA_ROOT%..\.." "%~d0\laragon" "C:\laragon") do (
    for /d %%P in ("%%~fR\bin\php\*") do (
        if exist "%%~fP\php.exe" set "SOA_PHP_DIR=%%~fP"
    )
)
if defined SOA_PHP_DIR set "PATH=%SOA_PHP_DIR%;%PATH%"
exit /b 0

:node_install_failed
popd
echo [GAGAL] Dependency JS belum berhasil dipasang. Periksa pesan npm di atas.
goto failed

:composer_install_failed
popd
echo [GAGAL] Dependency Laravel belum berhasil dipasang. Periksa pesan Composer di atas.
goto failed

:port_check_failed
popd
goto failed

:wrong_folder
echo [GAGAL] Letakkan RUN_SOA.bat di folder utama Service-Oriented-Architecture.
echo Folder tersebut harus berisi js dan laravel.
goto failed

:missing_node
echo [GAGAL] Node.js atau npm belum ditemukan.
echo Gunakan Node.js 24 atau lebih baru dan pastikan node serta npm tersedia di PATH.
echo Anda juga dapat menjalankannya dari terminal Laragon.
goto failed

:missing_php
echo [GAGAL] PHP belum ditemukan. Gunakan PHP 8.3 atau lebih baru.
echo Jalankan BAT dari terminal Laragon jika PHP belum tersedia di PATH Windows.
goto failed

:old_php
echo [GAGAL] Laravel pada proyek ini memerlukan PHP 8.3 atau lebih baru.
goto failed

:missing_composer
echo [GAGAL] Folder vendor belum tersedia dan Composer belum ditemukan.
echo Pasang Composer, atau jalankan composer install dari terminal Laragon.
goto failed

:missing_env
echo [GAGAL] Pastikan js\.env dan laravel\.env sudah disiapkan.
echo Gunakan konfigurasi proyek yang sudah Anda pakai sebelumnya.
goto failed

:key_generation_failed
popd
echo [GAGAL] APP_KEY atau cache konfigurasi Laravel belum siap.
goto failed

:failed
echo.
echo Persiapan belum selesai. Periksa pesan di atas, lalu jalankan kembali.
pause
exit /b 1
