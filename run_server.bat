@echo off
TITLE Backend Server
 
@REM cd /d "D:\fms\FeeManagementSystem_full_backup"
cd /d "%~dp0"

:start
echo Starting Backend Server...
echo If the window closes, it will restart automatically.
call npm start

echo.
echo Server stopped. Restarting in 5 seconds...
echo Press CTRL+C to cancel.
timeout /t 5
goto start
