# Starts the server, checks /health, connects the phone and launches the debug app.
$ErrorActionPreference = 'Continue'
$log = 'D:\WakeMind-server\dev-all.log'
Start-Transcript -Path $log -Force | Out-Null
Set-Location 'D:\WakeMind-server'
if (-not (Test-Path 'node_modules')) { npm install }
Start-Process powershell -ArgumentList '-NoExit','-Command',"Set-Location 'D:\WakeMind-server'; npm run dev"
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  try { $r = Invoke-RestMethod http://localhost:3000/health -TimeoutSec 3; Write-Host ("HEALTH: " + ($r | ConvertTo-Json -Compress)); $ok = $true; break } catch { }
}
if (-not $ok) { Write-Host 'HEALTH: FAILED (see server window)'; Stop-Transcript | Out-Null; return }
adb devices
adb reverse tcp:3000 tcp:3000
Set-Location 'D:\WakeMind'
npm run android
Write-Host 'APP LAUNCH FINISHED'
Stop-Transcript | Out-Null
