@echo off
setlocal
chcp 65001 >nul
title Honu Lab
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 22+ is required. https://nodejs.org/
  pause
  exit /b 1
)
if exist "%~dp0local\server.cjs" (
  node.exe "%~dp0local\server.cjs" --open
) else (
  node.exe "%~dp0src\server.cjs" --open
)
if errorlevel 1 pause
