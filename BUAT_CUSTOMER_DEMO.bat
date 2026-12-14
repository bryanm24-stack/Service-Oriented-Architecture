@echo off
setlocal
cd /d "%~dp0js"
if not exist ".env" (echo Jalankan RUN_SOA.bat --setup terlebih dahulu. & pause & exit /b 1)
call npm.cmd run db:migrate
if errorlevel 1 (echo Migrasi gagal. Periksa MySQL dan js\.env. & pause & exit /b 1)
call npm.cmd run db:seed:customer
if errorlevel 1 (echo Customer dummy gagal dibuat. Data lama tidak ditimpa. Periksa pesan di atas. & pause & exit /b 1)
echo.
echo Buka http://127.0.0.1:8000
echo Email: customer.demo@example.com
echo Password awal akun baru: 12345678
echo Jika akun sudah pernah dibuat, password yang sudah diganti tetap dipertahankan.
pause
