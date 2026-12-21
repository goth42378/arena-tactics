@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
set "PATH=%~dp0tools\node;%PATH%"
echo ====================================================
echo   Project Arena - 8-AI Batch Tournament Runner
echo ====================================================
set "GAMES=100"
set /p GAMES=Enter number of matches (default 100, e.g. 100 or 1000): 
echo Running %GAMES% 8-AI matches...
call "%~dp0tools\node\npm.cmd" run tournament -- --games %GAMES% --out "reports\tournament_%GAMES%.json"
echo Done! Report saved to reports\tournament_%GAMES%.json
pause
