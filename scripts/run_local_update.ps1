<#
.SYNOPSIS
  Local Windows helper for banks/official pages blocked on GitHub Actions IP (currently 聯邦銀行).
  Invoke with ExecutionPolicy Bypass without changing system-wide policy:
    powershell -ExecutionPolicy Bypass -File .\scripts\run_local_update.ps1 -Banks "聯邦銀行"

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\run_local_update.ps1 -DryRun -Banks "聯邦銀行"
  powershell -ExecutionPolicy Bypass -File .\scripts\run_local_update.ps1 -Banks "聯邦銀行" -LogToFile
  powershell -ExecutionPolicy Bypass -File .\scripts\run_local_update.ps1 -Banks "聯邦銀行" -CheckAll -ForceAI
#>

param(
    [string]$Banks = "",
    [switch]$DryRun,
    [switch]$CheckAll,
    [switch]$ForceAI,
    [switch]$SkipDiscovery,
    [switch]$LogToFile,
    [string]$Model = ""
)

$ErrorActionPreference = "Stop"
$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONUTF8 = "1"
$env:PYTHONIOENCODING = "utf-8"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

# Ensure GEMINI_API_KEY is picked up from User scope if not already present in this process
if (-not $env:GEMINI_API_KEY) {
    $userKey = [Environment]::GetEnvironmentVariable("GEMINI_API_KEY", "User")
    if ($userKey) {
        $env:GEMINI_API_KEY = $userKey
    }
}

$PythonExe = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $PythonExe) {
    $fallbackPy = Join-Path $env:LOCALAPPDATA "Programs\Python\Python315\python.exe"
    if (Test-Path $fallbackPy) {
        $PythonExe = $fallbackPy
    } else {
        throw "Python executable not found."
    }
}

$ArgsList = @("scripts/update_cards.py", "--use-playwright")
if ($CheckAll) {
    $ArgsList += "--check-all"
} else {
    $ArgsList += "--only-due"
}
if ($DryRun) { $ArgsList += "--dry-run" }
if ($ForceAI) { $ArgsList += "--force-ai" }
if ($SkipDiscovery) { $ArgsList += "--skip-discovery" }
if ($Banks) { $ArgsList += @("--banks", $Banks) }
if ($Model) { $ArgsList += @("--model", $Model) }

$LogDir = Join-Path $RepoRoot ".cache"
$LogFile = Join-Path $LogDir "local_update.log"
if ($LogToFile) {
    New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
    $stamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Add-Content -Path $LogFile -Encoding UTF8 -Value "`n===== [$stamp] $PythonExe $($ArgsList -join ' ') ====="
    # Avoid Windows PowerShell 5.1 Tee-Object (hardcoded UTF-16LE) mixing encodings with Add-Content UTF8
    & $PythonExe @ArgsList 2>&1 | ForEach-Object {
        $line = "$_"
        Write-Host $line
        $line
    } | Out-File -FilePath $LogFile -Encoding utf8 -Append
    $rc = $LASTEXITCODE
    if ($rc -eq 0) {
        & $PythonExe "scripts/validate_data.py" 2>&1 | ForEach-Object {
            $line = "$_"
            Write-Host $line
            $line
        } | Out-File -FilePath $LogFile -Encoding utf8 -Append
        $rc = $LASTEXITCODE
    }
    exit $rc
} else {
    Write-Host "Running: $PythonExe $($ArgsList -join ' ')" -ForegroundColor Cyan
    & $PythonExe @ArgsList
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
    & $PythonExe "scripts/validate_data.py"
    exit $LASTEXITCODE
}
