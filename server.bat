@echo off
setlocal EnableExtensions EnableDelayedExpansion
title CRM Launcher

cd /d "%~dp0"

echo ==========================================
echo          STARTING CRM SYSTEM
echo ==========================================
echo.

REM ==============================
REM Check Node.js
REM ==============================

where node >nul 2>&1

if errorlevel 1 (
    echo [ERROR] Node.js not found.
    pause
    exit /b 1
)

echo [OK] Node.js found.

REM ==============================
REM Check MongoDB
REM ==============================

sc query MongoDB | find "RUNNING" >nul 2>&1

if errorlevel 1 (
    echo [*] Starting MongoDB...

    net start MongoDB >nul 2>&1

    if errorlevel 1 (
        echo [ERROR] MongoDB could not start.
        echo Try running CRM Server as Administrator.
        pause
        exit /b 1
    )
)

echo [OK] MongoDB is running.

REM ==============================
REM Check server.js
REM ==============================

if not exist "server.js" (
    echo [ERROR] server.js not found.
    echo Folder: %CD%
    pause
    exit /b 1
)

REM ==============================
REM Check existing server
REM ==============================

netstat -aon | findstr ":5000" | findstr "LISTENING" >nul 2>&1

if not errorlevel 1 (
    echo [OK] CRM Server is already running.
    echo [*] Opening CRM...

    start "" "http://localhost:5000"

    timeout /t 2 /nobreak >nul
    exit /b 0
)

REM ==============================
REM Start Node.js Backend
REM ==============================

echo [*] Starting CRM Backend...

start "CRM Backend" /min cmd /c "node server.js"

REM ==============================
REM Wait for backend
REM ==============================

echo [*] Waiting for server...

set /a COUNT=0

:WAIT_SERVER

timeout /t 1 /nobreak >nul

netstat -aon | findstr ":5000" | findstr "LISTENING" >nul 2>&1

if not errorlevel 1 goto SERVER_READY

set /a COUNT+=1

if !COUNT! GEQ 30 goto SERVER_FAILED

goto WAIT_SERVER


:SERVER_READY

echo.
echo ==========================================
echo       CRM STARTED SUCCESSFULLY
echo ==========================================
echo.
echo CRM URL: http://localhost:5000
echo.
echo [*] Opening CRM in browser...

start "" "http://localhost:5000"

timeout /t 3 /nobreak >nul

exit /b 0


:SERVER_FAILED

echo.
echo ==========================================
echo          SERVER START FAILED
echo ==========================================
echo.
echo Backend did not start within 30 seconds.
echo.
echo Testing backend manually...
echo.

node server.js

echo.
pause
exit /b 1