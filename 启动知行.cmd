@echo off
cd /d "%~dp0"
set "PY=.tmp\venv\Scripts\python.exe"
if not exist "%PY%" set "PY=.tmp\server\tools\python.exe"
if not exist "%PY%" (
 echo Python setup required. See backend\README.md
 pause
 exit /b 1
)
"%PY%" -B backend\launch.py
if errorlevel 1 (
 pause
 exit /b 1
)
