param(
    [string]$NodeDirectory = "",
    [string]$HostAddress = "127.0.0.1"
)

$ErrorActionPreference = "Stop"
$repository = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $repository

$python = Join-Path $repository ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    throw "Virtual environment Python not found: $python"
}

$corsOrigin = "http://${HostAddress}:5173"
$backendCommand = "`$env:APP_CORS_ORIGINS='$corsOrigin'; Set-Location '$repository'; & '$python' -m uvicorn app.main:app --app-dir backend --host '$HostAddress' --port 8000"
Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", $backendCommand

Set-Location (Join-Path $repository "frontend")
$frontendCommand = ""
if ($NodeDirectory) {
    $npm = Join-Path $NodeDirectory "npm.cmd"
    $frontendCommand = "`$env:VITE_API_BASE_URL='http://${HostAddress}:8000'; Set-Location '$repository\frontend'; & '$npm' run dev -- --host '$HostAddress' --port 5173"
} else {
    $frontendCommand = "`$env:VITE_API_BASE_URL='http://${HostAddress}:8000'; Set-Location '$repository\frontend'; npm.cmd run dev -- --host '$HostAddress' --port 5173"
}
Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", $frontendCommand

Write-Host "Started backend at http://${HostAddress}:8000"
Write-Host "Started frontend at http://${HostAddress}:5173"
