@echo off
title STOMPED 3D V12
echo Demarrage du mini-serveur local V12 (uniquement sur ce PC)...
echo Laisse cette fenetre ouverte pendant ta session, puis ferme-la a la fin.
where python >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:8774/v12-3d/"
  python "%~dp0tools\serve.py" 8774
  goto :end
)
where py >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:8774/v12-3d/"
  py "%~dp0tools\serve.py" 8774
  goto :end
)
echo Python introuvable : le jeu ne peut pas demarrer.
pause
:end
