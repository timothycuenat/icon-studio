@echo off
setlocal
cd /d "%~dp0app"
if not exist "dist\index.html" (
  echo Dossier app\dist introuvable. Dans le dossier app, lance : npm run build
  pause
  exit /b 1
)
if not exist "banque" mkdir "banque"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\server\serve.ps1" -Root "%~dp0app\dist" -Library "%~dp0app\banque\library.json" -Export "%~dp0output" -Port 4173
if errorlevel 1 pause
endlocal
