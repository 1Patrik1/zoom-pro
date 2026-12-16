# Zoom Pro - Registrace automaticke nocni zalohy ve Windows Task Scheduler
# Uloha: ZoomPro-NightlyBackup
# Beh: Kazdy den ve 02:00 rano
# Cil: node E:\projects\zoom-pro\scripts\backup-db.mjs

$ErrorActionPreference = 'Stop'
$TaskName = "ZoomPro-NightlyBackup"
$ScriptPath = "E:\projects\zoom-pro\scripts\backup-db.mjs"
$NodeExe = (Get-Command node).Source

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  Zoom Pro - Nastaveni automaticke nocni zalohy na disk E:" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

if (-not (Test-Path $ScriptPath)) {
    Write-Error "Skript $ScriptPath nebyl nalezen."
}

$Action = New-ScheduledTaskAction -Execute $NodeExe -Argument "`"$ScriptPath`"" -WorkingDirectory "E:\projects\zoom-pro"
$Trigger = New-ScheduledTaskTrigger -Daily -At "02:00"
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description "Automaticka nocni zaloha Zoom Pro PostgreSQL databaze na disk E."

Write-Host "Planovana uloha ZoomPro-NightlyBackup byla uspesne zaregistrovana." -ForegroundColor Green
Write-Host "Spousteni: Kazdou noc ve 02:00" -ForegroundColor White
Write-Host "Prikaz: $NodeExe $ScriptPath" -ForegroundColor White
Write-Host "Ukladani: E:\projects\zoom-pro\backups (poslednich 14 zaloh)" -ForegroundColor White
