@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22.13 or newer first. & pause & exit /b 1)
start "Sable & Sin" cmd /k node server.mjs
 timeout /t 2 /nobreak >nul
start http://localhost:3000
