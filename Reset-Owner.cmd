@echo off
cd /d "%~dp0"
choice /m "Generate a new password for bruno and revoke all current sessions"
if errorlevel 2 exit /b 0
docker compose exec -T api node - < scripts/reset-owner.cjs
pause
