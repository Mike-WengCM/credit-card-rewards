<#
.SYNOPSIS
  Optional local Windows helper for banks/official pages blocked on GitHub Actions IP.
  Does NOT register any scheduled task automatically.

.EXAMPLE
  .\scripts\run_local_update.ps1 -DryRun
  .\scripts\run_local_update.ps1 -Banks "中國信託,聯邦銀行"
  .\scripts\run_local_update.ps1 -CheckAll -ForceAI
#>

param(
    [string]$Banks = "",
    [switch]$DryRun,
    [switch]$CheckAll,
    [switch]$ForceAI,
    [switch]$SkipDiscovery,
    [string]$Model = ""
)

$ErrorActionPreference = "Stop"
$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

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

Write-Host "Running: python $($ArgsList -join ' ')" -ForegroundColor Cyan
python @ArgsList
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

python scripts/validate_data.py
exit $LASTEXITCODE
