@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
set "PATH=%~dp0tools\node;%PATH%"
set "NODE_BIN=%~dp0tools\node\node.exe"
if not exist "%NODE_BIN%" set "NODE_BIN=node"
set "NPM_BIN=%~dp0tools\node\npm.cmd"
if not exist "%NPM_BIN%" set "NPM_BIN=npm"
if not exist "apps\commentary-studio\dist\web\index.html" (
  echo [Commentary Studio] Building Broadcast Studio UI for first launch...
  call "%NPM_BIN%" run studio:build
  if errorlevel 1 (
    echo [Error] Commentary Studio build failed.
    pause
    exit /b 1
  )
)
echo [Commentary Studio] Starting Broadcast Studio at http://127.0.0.1:4178 ...
call "%NPM_BIN%" run studio -- --open
pause
