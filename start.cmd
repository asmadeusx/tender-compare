@echo off
setlocal
chcp 65001 >nul
title Svod - Tender Compare
rem ASCII-only stub. All logic lives in start.ps1 (UTF-8 with BOM).
rem Win10 cmd.exe misparses non-ASCII batch lines after chcp 65001.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0_launch.ps1"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo [error] launcher exited with code %RC%. See messages above.
  pause
)
endlocal & exit /b %RC%