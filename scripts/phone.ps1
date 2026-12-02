# Started by "Open on phone.bat". Makes sure ReshmeTrack is running, then shares the prices with phones on the same
# Wi-Fi until this window is closed. Staff pages are refused over Wi-Fi. Changes no Windows settings. Plain ASCII only.
param([int]$ApiPort = 8000, [int]$SitePort = 4731, [int]$PhonePort = 4732)

$root = Split-Path $PSScriptRoot -Parent
$frontend = Join-Path $root 'frontend'

# Starts the backend and site if needed, builds the latest version, and records today's CSB check.
& (Join-Path $PSScriptRoot 'start.ps1') -ApiPort $ApiPort -SitePort $SitePort -NoBrowser
if ($LASTEXITCODE -eq 1) { exit 1 }
$env:RESHME_BACKEND = "http://127.0.0.1:$ApiPort"

if (Get-NetTCPConnection -State Listen -LocalPort $PhonePort -ErrorAction SilentlyContinue) {
    Write-Host "  PROBLEM: Port $PhonePort is in use. Is another 'Open on phone' window already open?" -ForegroundColor Red
    exit 1
}

# The address phones use: this computer's address on its connected network.
$nets = @(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' })
if (-not $nets) { Write-Host '  PROBLEM: This computer is not connected to a network.' -ForegroundColor Red; exit 1 }

Write-Host '  ------------------------------------------------------------'
Write-Host '  ON YOUR PHONE' -ForegroundColor Green
Write-Host '  1. Connect the phone to the same Wi-Fi:' -NoNewline
foreach ($n in $nets) { Write-Host " $((Get-NetConnectionProfile -InterfaceIndex $n.InterfaceIndex -ErrorAction SilentlyContinue).Name)" -NoNewline -ForegroundColor Yellow }
Write-Host ''
Write-Host '  2. Open Chrome and type exactly:'
foreach ($n in $nets) { Write-Host "       http://$($n.IPv4Address.IPAddress):$PhonePort" -ForegroundColor Yellow }
Write-Host '  3. Chrome menu (three dots) > Add to Home screen.'
Write-Host ''
Write-Host '  Anyone on this Wi-Fi can see the prices while this window is open.'
Write-Host '  Use it only on your home Wi-Fi. Staff pages work only on this computer.'
Write-Host '  Close this window to stop sharing. The computer must stay on and awake.'
Write-Host '  ------------------------------------------------------------'
Write-Host ''
Set-Location $frontend
& node node_modules/vite/bin/vite.js preview --host 0.0.0.0 --port $PhonePort --strictPort --logLevel warn
