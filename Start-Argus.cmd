@echo off
setlocal
cd /d "%~dp0"
docker info >nul 2>&1 || (echo Start Docker Desktop in Linux containers mode first. & pause & exit /b 1)
if not exist .env (
 docker run --rm -v "%cd%:/app" -w /app node:24-bookworm-slim node scripts/setup.mjs || goto :failed
 echo Save the generated password before continuing.
 pause
)
docker compose up -d --build --wait --wait-timeout 200 || goto :failed
start "" "http://127.0.0.1:18128/"
exit /b 0
:failed
echo Startup failed. Run docker compose ps and check service logs in this folder.
pause
exit /b 1
