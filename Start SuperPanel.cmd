@echo off
setlocal
pushd "%~dp0"
set "NODE_EXE=node"
if exist "%~dp0runtime\node.exe" set "NODE_EXE=%~dp0runtime\node.exe"
"%NODE_EXE%" -e "process.exit(parseInt(process.versions.node,10)>=24 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo SuperPanel requires Node.js 24 or newer. Install the LTS release from https://nodejs.org/
  pause
  popd
  exit /b 1
)
set "HOST=127.0.0.1"
set "PORT=3000"
if not defined ROBIN_DB set "ROBIN_DB=%LOCALAPPDATA%\Robin SuperPanel\robin.sqlite"
echo Leave this window open while editing. Press Ctrl+C to stop SuperPanel.
"%NODE_EXE%" server\index.js --open
if errorlevel 1 pause
popd
endlocal
