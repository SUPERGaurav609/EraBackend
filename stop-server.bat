@echo off
setlocal enabledelayedexpansion
TITLE Stop CRM Server

echo ===================================================
echo             STOPPING CRM SYSTEM
echo ===================================================
echo.

set PORT=5000
set FOUND=0

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":%PORT%" ^| findstr "LISTENING"') do (
    set TARGET_PID=%%a
    if defined TARGET_PID (
        echo [*] Stopping CRM process with PID: !TARGET_PID!...
        taskkill /F /PID !TARGET_PID! >nul 2>nul
        set FOUND=1
    )
)

if "!FOUND!"=="1" (
    echo.
    echo ===================================================
    echo       CRM SERVER STOPPED SUCCESSFULLY.
    echo ===================================================
) else (
    echo [*] CRM Server is not currently running.
)

echo.
timeout /t 3
