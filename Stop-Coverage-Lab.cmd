@echo off
cd /d "%~dp0"
node.exe "%~dp0control.mjs" stop
if errorlevel 1 pause
