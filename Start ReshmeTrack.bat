@echo off
title ReshmeTrack
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" %*
if errorlevel 1 (pause) else ("%SystemRoot%\System32\timeout.exe" /t 12)
