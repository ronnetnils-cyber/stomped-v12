@echo off
title STOMPED 3D V13
echo Demarrage du mini-serveur local V13 (uniquement sur ce PC)...
echo Laisse cette fenetre ouverte pendant ta session, puis ferme-la a la fin.
where python >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:8775/v13-3d/"
  python "%~dp0tools\serve.py" 8775
  goto :end
)
where py >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:8775/v13-3d/"
  py "%~dp0tools\serve.py" 8775
  goto :end
)
echo Python introuvable : le jeu ne peut pas demarrer.
pause
:end
