@echo off
title ReshmeTrack - phone sharing (close to stop)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\phone.ps1" %*
pause
