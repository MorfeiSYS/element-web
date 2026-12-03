@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

title Element Desktop - Build Installer

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Build-DesktopInstaller.ps1" %*
set "EXITCODE=%ERRORLEVEL%"

if not "%EXITCODE%"=="0" (
    echo.
    echo Сборка завершилась с кодом %EXITCODE%.
    echo Скопируйте текст выше и нажмите любую клавишу...
    pause >nul
)

exit /b %EXITCODE%