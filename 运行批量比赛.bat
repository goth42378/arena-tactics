@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PATH=%~dp0tools\node;%PATH%"
echo ====================================================
echo   《弈境：诸王纷争》 8-AI 无界面批量对称联赛启动器
echo ====================================================
set /p GAMES=请输入对局数量 (默认 100，推荐 100 或 1000): 
if "%GAMES%"=="" set "GAMES=100"
echo 正在运行 %GAMES% 局多进程 8-AI 联赛，请稍候...
call "%~dp0tools\node\npm.cmd" run tournament -- --games %GAMES% --out "reports\tournament_%GAMES%.json"
echo.
echo 运行完成！报告保存在 reports\tournament_%GAMES%.json
pause
