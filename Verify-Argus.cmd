@echo off
cd /d "%~dp0"
echo This restarts only the Argus services to check persistence.
docker compose exec -T api node - < scripts/probe.cjs > .local-before.tmp
if errorlevel 1 goto :failed
docker compose stop web api objects db || goto :failed
docker compose up -d --wait --wait-timeout 200 || goto :failed
docker compose exec -T api node - < scripts/probe.cjs > .local-after.tmp
if errorlevel 1 goto :failed
fc /b .local-before.tmp .local-after.tmp >nul || goto :failed
curl.exe -fsS http://127.0.0.1:18128/api/health || goto :failed
echo.
echo PASS - Same private workspace and storage marker after restart.
del .local-before.tmp .local-after.tmp
pause
exit /b 0
:failed
echo Restart or persistence check failed. Review docker compose ps.
pause
exit /b 1
