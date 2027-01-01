@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
echo Wingbits Coverage Lab - first setup
where.exe node.exe >nul 2>&1
if not errorlevel 1 goto version
echo.
echo Node.js 22.18 or later is needed and was not found.
where.exe winget.exe >nul 2>&1
if errorlevel 1 goto manual
choice /c YN /m "Install Node.js LTS with winget now"
if errorlevel 2 goto manual
winget install --id OpenJS.NodeJS.LTS -e --source winget
echo.
echo When it finishes, close this window and open Install-Coverage-Lab.cmd again.
pause
exit /b 0
:manual
echo Download the LTS version from https://nodejs.org/ and install it, then open this file again.
pause
exit /b 1
:version
node.exe -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)"
if errorlevel 1 (
  echo This Node.js is too old. Install the LTS version from https://nodejs.org/ and open this file again.
  pause
  exit /b 1
)
if exist "coverage-lab\.env" (
  echo This copy is already set up. Open Start-Coverage-Lab.cmd.
  pause
  exit /b 0
)
node.exe tools\setup.mjs %*
if errorlevel 1 (
  pause
  exit /b 1
)
echo.
echo Done. Open Start-Coverage-Lab.cmd to start it.
pause
