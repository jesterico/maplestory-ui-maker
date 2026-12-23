@echo off
title Button Maker
cd /d "%~dp0"
python -c "import PIL" 2>nul
if errorlevel 1 (
  echo Python with Pillow is needed. Install Python, then run: python -m pip install Pillow
  pause
  exit /b 1
)
python app.py %*
if errorlevel 1 pause
