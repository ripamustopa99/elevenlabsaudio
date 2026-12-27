@echo off
cd /d "%~dp0"
node src/cli.js generate %*
pause
