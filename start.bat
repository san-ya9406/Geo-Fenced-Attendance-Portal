@echo off
title CampusFlow
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install the LTS version from https://nodejs.org then double-click start.bat again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing packages, please wait...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo Starting CampusFlow at http://localhost:5173
call npm start
pause
