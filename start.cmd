@echo off
chcp 65001 >nul
title Свод тендеров
cd /d "%~dp0"

echo ╔══════════════════════════════════════════════╗
echo ║         Свод тендеров — запуск               ║
echo ╚══════════════════════════════════════════════╝
echo.

:: 0) Освобождаем порт 8787
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :8787 ^| findstr LISTENING') do (
  echo [очистка] освобождаем порт 8787 (PID %%a)
  taskkill /PID %%a /F >nul 2>&1
)
timeout /t 1 /nobreak >nul

:: 1) ищем правильный Node: сначала через fnm, потом по каталогу fnm
set "NODE="
set "FNM="
for /f "delims=" %%i in ('where fnm 2^>nul') do set "FNM=%%i"
if defined FNM (
  for /f "delims=" %%v in ('fnm exec --using=default node -p "process.execPath" 2^>nul') do set "NODE=%%v"
)
if not defined NODE (
  for /f "delims=" %%d in ('dir /b /o:n "%LOCALAPPDATA%\fnm\node-versions\v2*" 2^>nul') do set "NODEDIR=%%d"
  if defined NODEDIR set "NODE=%LOCALAPPDATA%\fnm\node-versions\%NODEDIR%\installation\node.exe"
)

if not exist "%NODE%" (
  echo [ошибка] Не найден Node.js 20+.
  echo Установите fnm и выполните в PowerShell: fnm install 22 ^&^& fnm default 22
  echo.
  pause
  exit /b 1
)

for /f "delims=" %%v in ('"%NODE%" --version') do echo [ok] Node.js %%v

if not exist "node_modules" (
  echo [ошибка] Нет node_modules — выполните в PowerShell: npm install
  pause
  exit /b 1
)

echo [старт] сервер на http://127.0.0.1:8787
start "" /b "%NODE%" server.js

:: ждём готовности порта (до 15 с), потом открываем браузер
set /a tries=0
:wait
timeout /t 1 /nobreak >nul
curl -s -o nul http://127.0.0.1:8787/api/health && goto ready
set /a tries+=1
if %tries% lss 15 goto wait
echo [предупреждение] сервер не ответил за 15 с — открываю браузер всё равно

:ready
start http://127.0.0.1:8787
echo.
echo [готово] приложение запущено. Окно можно свернуть.
echo Нажмите любую клавишу здесь, чтобы остановить сервер.
echo.
pause >nul

:: При выходе убиваем сервер
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :8787 ^| findstr LISTENING') do (
  taskkill /PID %%a /F >nul 2>&1
)
exit /b 0