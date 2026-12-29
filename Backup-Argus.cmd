@echo off
setlocal
cd /d "%~dp0"
set "target=backups\argus-%RANDOM%-%RANDOM%"
if exist "%target%" exit /b 1
mkdir "%target%\objects" || exit /b 1
docker compose stop web api || goto :failed
docker compose exec -T db pg_dump -U argus -Fc argus > "%target%\database.dump" || goto :failed
docker compose exec -T db pg_restore --list < "%target%\database.dump" > "%target%\contents.txt" || goto :failed
docker compose stop objects || goto :failed
docker compose cp objects:/data/. "%target%\objects" || goto :failed
docker compose up -d --wait --wait-timeout 200 || goto :failed
echo Backup created in %target%. Move the backup to independent storage.
echo Keep .env private and store it separately. Full restoration verification is still required.
pause
exit /b 0
:failed
echo Backup incomplete. Do not use it for recovery.
docker compose up -d --wait --wait-timeout 200
pause
exit /b 1
