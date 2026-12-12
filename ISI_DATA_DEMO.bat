@echo off
setlocal
cd /d "%~dp0js"
if not exist ".env" (echo Jalankan RUN_SOA.bat --setup terlebih dahulu. & pause & exit /b 1)
call npm.cmd run db:seed:demo
if errorlevel 1 (echo Data demo gagal dibuat. Periksa pesan di atas. & pause & exit /b 1)
echo Buka http://127.0.0.1:8000 dan gunakan akun di PANDUAN_DEMO.md
pause
