@echo off
cd /d "%~dp0output"
chcp 65001 >nul
node.exe "sector-report\report.mjs"
pause
