# Started by "Start ReshmeTrack.bat". Starts whatever is not already running, waits for today's CSB check and opens the site.
# It changes no Windows settings. Keep this file plain ASCII: Windows PowerShell 5.1 misreads anything else.
param([int]$ApiPort = 8000, [int]$SitePort = 4731, [switch]$NoBrowser)
$env:RESHME_BACKEND = "http://127.0.0.1:$ApiPort"

$root = Split-Path $PSScriptRoot -Parent
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'
$api = "http://127.0.0.1:$ApiPort/api/v1/status"
$site = "http://localhost:$SitePort/"

function Get-Page($url) { try { (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 5).Content } catch { $null } }
function Get-Status { $t = Get-Page $api; if ($t) { try { $s = $t | ConvertFrom-Json; if ($s.status) { return $s } } catch { } } return $null }
function Test-Site { $t = Get-Page $site; return ($t -and $t.Contains('ReshmeTrack')) }
function Test-Busy($port) { return [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) }
function Stop-Here($text) { Write-Host ''; Write-Host "  PROBLEM: $text" -ForegroundColor Red; Write-Host ''; exit 1 }
function Wait-Until($test, $seconds) {
    $end = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $end) { if (& $test) { return $true }; Start-Sleep -Milliseconds 700 }
    return $false
}

Write-Host ''
Write-Host '  ReshmeTrack' -ForegroundColor Green
Write-Host ''

if (-not (Test-Path $python)) { Stop-Here 'The Python environment is missing. Follow "Run" in README.md once, then try again.' }
if (-not (Test-Path (Join-Path $frontend 'node_modules'))) { Stop-Here 'The site is not installed. In the frontend folder run: npm ci' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Stop-Here 'Node.js is not installed, or Windows cannot find it.' }

# Backend
$before = Get-Status
if ($before) {
    Write-Host '  Backend   already running'
} else {
    if (Test-Busy $ApiPort) { Stop-Here "Another program is using port $ApiPort. Close it and try again." }
    Write-Host '  Backend   starting...'
    Start-Process cmd -WindowStyle Minimized -WorkingDirectory $backend -ArgumentList '/k', "title ReshmeTrack backend - close to stop & .venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port $ApiPort"
    if (-not (Wait-Until { Get-Status } 60)) { Stop-Here 'The backend did not start. Open the "ReshmeTrack backend" window on the taskbar to see why.' }
    $fresh = $true
}

# Site
if (Test-Site) {
    Write-Host '  Site      already running'
} else {
    if (Test-Busy $SitePort) { Stop-Here "Another program is using port $SitePort. Close it and try again." }
    Write-Host '  Site      starting...'
    # Not through npm: it renames the window, and you could not tell which one to close.
    # The built app, not the development server: only the built one can be installed and work offline.
    $vite = 'node_modules/vite/bin/vite.js'
    $built = Get-Item (Join-Path $frontend 'dist\sw.js') -ErrorAction SilentlyContinue
    $newest = Get-ChildItem (Join-Path $frontend 'src'), (Join-Path $frontend 'public'), (Join-Path $frontend 'index.html'), (Join-Path $frontend 'vite.config.js'), (Join-Path $frontend 'package-lock.json') -Recurse -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1
    if (-not $built -or $newest.LastWriteTime -gt $built.LastWriteTime) {
        Write-Host '  Site      building the latest version...'
        Push-Location $frontend; $log = & node $vite build 2>&1; $code = $LASTEXITCODE; Pop-Location
        if ($code -ne 0) { $log | Select-Object -Last 8 | ForEach-Object { Write-Host "    $_" }; Stop-Here 'The site could not be built. Send the lines above for help.' }
    }
    Start-Process cmd -WindowStyle Minimized -WorkingDirectory $frontend -ArgumentList '/k', "title ReshmeTrack site - close to stop & node $vite preview --mode thiscomputer --port $SitePort"
    if (-not (Wait-Until { Test-Site } 60)) { Stop-Here 'The site did not start. Open the "ReshmeTrack site" window on the taskbar to see why.' }
}

# The backend checks CSB as it starts. Wait for that result rather than assume it.
$today = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTimeOffset]::UtcNow, 'India Standard Time').ToString('yyyy-MM-dd')
if ($fresh) {
    Write-Host '  CSB       checking (up to 2 minutes)...'
    $since = [DateTimeOffset]::UtcNow.AddMinutes(-2)
    $null = Wait-Until { $s = Get-Status; $s -and $s.attempted_at -and ([DateTimeOffset]::Parse($s.attempted_at) -gt $since) } 120
}
$now = Get-Status
$time = if ($now -and $now.attempted_at) { [DateTimeOffset]::Parse($now.attempted_at).ToString('d MMM, h:mm tt') } else { 'never' }
$done = $now -and $now.attempted_at -and $now.attempted_at.StartsWith($today)
if ($done -and $now.status -eq 'success') { Write-Host "  CSB       recorded ($time)" -ForegroundColor Green }
elseif ($done -and $now.status -eq 'partial') { Write-Host "  CSB       partly recorded ($time). Open Records in the staff panel." -ForegroundColor Yellow }
else { Write-Host "  CSB       NOT recorded today. Check the internet. Last try: $time" -ForegroundColor Red }

$copy = Join-Path $backend "backups\daily\reshme-$today.db"
$null = Wait-Until { Test-Path $copy } 15
if (Test-Path $copy) { Write-Host ('  Backup    saved ({0:h:mm tt})' -f (Get-Item $copy).LastWriteTime) -ForegroundColor Green }
else { Write-Host '  Backup    NOT made today' -ForegroundColor Red }

Write-Host ''
Write-Host "  Farmers   $site"
Write-Host "  Staff     ${site}admin"
Write-Host ''
Write-Host '  Keep the two minimized "ReshmeTrack" windows open. Close them to stop.'
Write-Host ''
if (-not $NoBrowser) { Start-Process $site }
if (-not ($done -and $now.status -ne 'failed')) { exit 2 }
exit 0
