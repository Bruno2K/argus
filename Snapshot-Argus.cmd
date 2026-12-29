@echo off
setlocal
cd /d "%~dp0"
if not exist .env (echo Use the existing M3 application folder. & exit /b 1)
if not exist backups mkdir backups || exit /b 1
set "name=m3-%RANDOM%-%RANDOM%"
if exist "backups\%name%" exit /b 1
docker compose run --rm --no-deps -v "%cd%\backups:/copies" api node scripts/snapshot.cjs create "/copies/%name%" || goto :failed
echo Created backups\%name%. Record the manifest fingerprint shown above separately.
echo Store the full directory privately on independent encrypted storage.
pause
exit /b 0
:failed
echo Snapshot incomplete. Keep any earlier verified backup.
pause
exit /b 1
