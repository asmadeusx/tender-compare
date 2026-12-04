@echo off
chcp 65001 >nul
title Свод тендеров

echo ╔══════════════════════════════════════════════╗
echo ║         Свод тендеров — запуск               ║
echo ╚══════════════════════════════════════════════╝
echo.

:: Проверка Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ошибка] Node.js не найден в PATH.
    echo Установите Node.js 22+ с https://nodejs.org
    echo.
    pause
    exit /b 1
)

:: Версия Node
for /f "tokens=*" %%v in ('node --version') do set NODE_VER=%%v
echo [ok] Node.js %NODE_VER%

:: Проверка зависимостей
if not exist "node_modules" (
    echo [установка] node_modules...
    call npm install
    if %errorlevel% neq 0 (
        echo [ошибка] npm install завершился с ошибкой
        pause
        exit /b 1
    )
)

:: Запуск сервера в фоне, браузер откроется после готовности
echo [старт] сервер на http://127.0.0.1:8787
echo [подсказка] закройте это окно, чтобы остановить сервер
echo.

:: Ждём, пока сервер откроет порт, затем открываем браузер
start "" /b cmd /c "node server.js"
timeout /t 2 /nobreak >nul

:: Проверяем, что сервер откликнулся
for /l %%i in (1,1,10) do (
    curl -s -o nul http://127.0.0.1:8787/api/health && goto :ready
    timeout /t 1 /nobreak >nul
)
echo [предупреждение] сервер не ответил за 10 секунд, но продолжаем...

:ready
echo [браузер] открываем http://127.0.0.1:8787
start http://127.0.0.1:8787
echo.
echo [готово] приложение запущено. Окно можно свернуть.
echo Нажмите Ctrl+C для остановки сервера.
echo.

:: Держим окно открытым, чтобы сервер работал
pause