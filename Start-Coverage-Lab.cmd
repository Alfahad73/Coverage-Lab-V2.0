@echo off
cd /d "%~dp0"
where.exe node.exe >nul 2>&1
if errorlevel 1 (
  echo Coverage Lab requires Node.js 22.18 or later.
  pause
  exit /b 1
)
if not exist "coverage-lab\dist\web\index.html" (
  echo Run node tools\setup.mjs on a new installation, or rebuild an existing copy.
  pause
  exit /b 1
)
node.exe "%~dp0control.mjs" start
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "http://127.0.0.1:8505/"
