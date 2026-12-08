@echo off
title STOMPED 3D V12 — ACCES TELEPHONE (WIREGUARD)
echo ============================================================
echo   STOMPED 3D V12 — SERVEUR PRIVE WIREGUARD (10.99.0.195)
echo ============================================================
echo.
echo Ouvre sur ton telephone (avec WireGuard actif) :
echo   http://10.99.0.195:8774/v12-3d/
echo.
echo Laisse cette fenetre ouverte pendant ta partie, puis ferme-la a la fin.
echo.
where python >nul 2>nul
if %errorlevel%==0 (
  python "%~dp0tools\serve.py" 8774 --wg
  goto :end
)
where py >nul 2>nul
if %errorlevel%==0 (
  py "%~dp0tools\serve.py" 8774 --wg
  goto :end
)
echo Python introuvable : impossible de demarrer le serveur.
pause
:end
