@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Node.js is required. Install Node.js 24 LTS, then run this file again.
 pause
 exit /b 1
)
call npm ci
if errorlevel 1 goto failed
call npm test
if errorlevel 1 goto failed
call npm run dist:win
if errorlevel 1 goto failed
echo.
echo Build succeeded. Installer is in the release folder.
explorer "%CD%\release"
pause
exit /b 0
:failed
echo.
echo Build failed. Please keep the error text above for diagnosis.
pause
exit /b 1
