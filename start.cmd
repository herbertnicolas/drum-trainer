@echo off
cd /d "%~dp0"
if not exist "D:\dev\nodejs\node.exe" (
  echo The environment is not set up yet. Follow README.md.
  pause
  exit /b 1
)
call env.cmd
rem Installs again whenever an update changes the dependencies.
fc /b package-lock.json node_modules\.installed-lock.json >nul 2>&1
if errorlevel 1 (
  call npm ci || (pause & exit /b 1)
  copy /y package-lock.json node_modules\.installed-lock.json >nul
)
call npm start || (pause & exit /b 1)
