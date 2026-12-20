@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "NODE_BIN=%~dp0tools\node\node.exe"
if not exist "%NODE_BIN%" set "NODE_BIN=node"
if not exist "apps\client\dist\index.html" (
  call "%~dp0tools\node\npm.cmd" run build
)
"%NODE_BIN%" "tools\serve-client.mjs" --open true --mode sandbox
pause
