# Zoom Pro — Windows Docker Watchdog & Health Guard
# Automaticky ověří dostupnost služeb na disku E:\projects\zoom-pro a v případě výpadku je restartuje.

$ErrorActionPreference = 'SilentlyContinue'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$LogFile = Join-Path $Root "backups\watchdog.log"
$Timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"

function Write-Log($msg) {
    $line = "[$Timestamp] $msg"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line -Force
}

$BackendHealthy = $false
$FrontendHealthy = $false

try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:5000/ready" -TimeoutSec 5
    if ($res.ok -eq $true -and $res.dependencies.database -eq 'ok') {
        $BackendHealthy = $true
    }
} catch {}

try {
    $res2 = Invoke-WebRequest -Uri "http://127.0.0.1:80" -TimeoutSec 5 -UseBasicParsing
    if ($res2.StatusCode -eq 200) {
        $FrontendHealthy = $true
    }
} catch {}

if ($BackendHealthy -and $FrontendHealthy) {
    Write-Log "✅ Všechny služby Zoom Pro (Frontend: 80, Backend: 5000, DB) jsou 100% zdravé a funkční."
    exit 0
} else {
    Write-Log "⚠️ Zjištěn výpadek (Backend: $BackendHealthy, Frontend: $FrontendHealthy). Restartuji Docker Desktop kontejnery..."
    docker compose -f docker-compose.prod.yml up -d 2>&1 | Out-String | ForEach-Object { Write-Log $_ }
    Start-Sleep -Seconds 10
    Write-Log "▶ Docker stack znovuspuštěn."
}
