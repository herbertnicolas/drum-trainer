@echo off
cd /d "%~dp0"
if not exist "D:\dev\nodejs\node.exe" (
  echo The environment is not set up yet. Follow README.md.
  pause
  exit /b 1
)
call env.cmd
if not exist node_modules (
  call npm ci || (pause & exit /b 1)
)
call npm start || (pause & exit /b 1)
