@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
set "PATH=%~dp0tools\node;%PATH%"
set "NODE_BIN=%~dp0tools\node\node.exe"
if not exist "%NODE_BIN%" set "NODE_BIN=node"
if not exist "apps\client\dist\index.html" (
  echo [Project Arena] Building client for first launch...
  call "%~dp0tools\node\npm.cmd" run build
  if errorlevel 1 (
    echo [Error] Build failed.
    pause
    exit /b 1
  )
)
"%NODE_BIN%" "tools\serve-client.mjs" --open true --mode sandbox
pause
