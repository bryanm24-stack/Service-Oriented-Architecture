@echo off
setlocal EnableExtensions DisableDelayedExpansion
title ProjectSOA - 10 Customer Dummy
cd /d "%~dp0js"
if errorlevel 1 goto wrong_folder
if not exist "package.json" goto wrong_folder
if not exist ".env" goto setup_required
where node.exe >nul 2>nul
if errorlevel 1 goto setup_required
where npm.cmd >nul 2>nul
if errorlevel 1 goto setup_required
node -e "require.resolve('sequelize');require.resolve('mysql2');require.resolve('dotenv')" >nul 2>nul
if errorlevel 1 goto setup_required
echo Pastikan MySQL aktif. Membuat 10 customer dengan data contoh lengkap.
call npm.cmd run db:migrate
if errorlevel 1 goto failed
call npm.cmd run db:seed:customer:dummy
if errorlevel 1 goto failed
echo.
echo Selesai. Buka http://127.0.0.1:8000
echo Akun: customer01@example.com sampai customer10@example.com
echo Password awal seluruh akun baru: 12345678
echo Akun yang sudah dibuat tidak direset dan data tidak digandakan.
echo Riwayat AI dan pembayaran DEMO adalah simulasi tanpa panggilan provider.
pause
exit /b 0
:setup_required
echo Jalankan RUN_SOA.bat --setup terlebih dahulu dan isi js\.env.
pause
exit /b 1
:wrong_folder
echo Letakkan BAT ini di folder utama yang memuat js dan laravel.
pause
exit /b 1
:failed
echo Gagal. Periksa pesan migrasi atau seeder di atas.
echo Seeder membatalkan pembuatan satu batch jika salah satu akun bermasalah.
pause
exit /b 1
