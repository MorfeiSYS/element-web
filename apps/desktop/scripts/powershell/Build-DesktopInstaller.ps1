<#
.SYNOPSIS
    Builds the Element Desktop Windows installer (Squirrel + MSI by default).

.DESCRIPTION
    Expects apps/desktop/webapp (and optionally webapp.asar) from Build-WebForDesktop.ps1.
    Compiles the Electron shell (tsc, copy-res) and runs electron-builder.

    Prefer Build-DesktopInstaller.cmd when double-clicking so the window stays open on failure.

.PARAMETER NoWait
    Exit immediately on error (CI/automation). Default: wait for Enter after a failure.

.EXAMPLE
    .\Build-DesktopInstaller.ps1

.EXAMPLE
    .\Build-DesktopInstaller.cmd -SquirrelOnly -CleanDistWorkdirs
#>
[CmdletBinding()]
param(
    [string] $RepoRoot,
    [ValidateSet("release", "nightly", "develop")]
    [string] $Profile = "release",
    [ValidateSet("x64", "ia32", "arm64")]
    [string] $Arch = "x64",
    [switch] $SquirrelOnly,
    [switch] $NpmRebuild,
    [switch] $RepackWebapp,
    [switch] $CleanDistWorkdirs,
    [string] $PnpmCommand,
    [switch] $NoWait
)

$ErrorActionPreference = "Stop"

try {
    . (Join-Path $PSScriptRoot "ElementDesktop.Build.Common.ps1")

    if (-not $RepoRoot) {
        $RepoRoot = Get-ElementDesktopRepoRoot
    }
    else {
        $RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path
    }

    $pnpm = Resolve-PnpmCommand -ExplicitPath $PnpmCommand
    $desktopDir = Join-Path $RepoRoot "apps\\desktop"
    $config = Get-ElementDesktopConfigDir -DesktopDir $desktopDir -Profile $Profile

    $webappDir = Join-Path $desktopDir "webapp"
    $webappAsar = Join-Path $desktopDir "webapp.asar"

    if (-not (Test-Path -LiteralPath $webappDir)) {
        throw "apps/desktop/webapp missing. Run Build-WebForDesktop.ps1 first."
    }

    if ($RepackWebapp -or -not (Test-Path -LiteralPath $webappAsar)) {
        Write-Host "=== Packing webapp.asar ===" -ForegroundColor Yellow
        New-ElementWebappAsar -Pnpm $pnpm -DesktopDir $desktopDir
    }

    Copy-Item -LiteralPath $config.BuildJson -Destination (Join-Path $desktopDir "variant.json") -Force
    Write-Host "Variant: $($config.BuildJson)"

    Write-Host "`n=== Compiling desktop (tsc, copy-res) ===" -ForegroundColor Yellow
    Invoke-RepoCommand -Pnpm $pnpm -WorkingDirectory $desktopDir -Arguments @("exec", "tsc")
    Invoke-NativeCommand -WorkingDirectory $desktopDir -FilePath "node" -Arguments @("scripts/copy-res.ts")

    $distDir = Join-Path $desktopDir "dist"
    if ($CleanDistWorkdirs -and (Test-Path -LiteralPath $distDir)) {
        Get-ChildItem -LiteralPath $distDir -Directory -Filter "__msi-*" -ErrorAction SilentlyContinue |
            ForEach-Object {
                Write-Host "Removing $($_.FullName)"
                Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
            }
    }

    $builderArgs = @("exec", "electron-builder", "--$Arch", "--publish", "never")
    if (-not $NpmRebuild) {
        $builderArgs += "--config.npmRebuild=false"
    }
    if ($SquirrelOnly) {
        $builderArgs += "--win", "squirrel"
    }

    Write-Host "`n=== electron-builder ===" -ForegroundColor Yellow
    Invoke-RepoCommand -Pnpm $pnpm -WorkingDirectory $desktopDir -Arguments $builderArgs -Environment @{
        VARIANT_PATH = $config.BuildJson
    }

    $squirrelExe = Get-ChildItem -LiteralPath (Join-Path $distDir "squirrel-windows") -Filter "*.exe" -ErrorAction SilentlyContinue |
        Select-Object -First 1
    $msi = Get-ChildItem -LiteralPath $distDir -Filter "*.msi" -ErrorAction SilentlyContinue |
        Select-Object -First 1

    Write-Host "`n=== Artifacts ===" -ForegroundColor Green
    if ($squirrelExe) {
        Write-Host "  $($squirrelExe.FullName)  ($([math]::Round($squirrelExe.Length / 1MB, 1)) MB)"
    }
    if ($msi) {
        Write-Host "  $($msi.FullName)  ($([math]::Round($msi.Length / 1MB, 1)) MB)"
    }
    Write-Host "  $(Join-Path $distDir 'win-unpacked\\Element.exe')  (unpacked)"
    if (-not $squirrelExe -and -not $msi) {
        throw "No .exe or .msi found under dist. Check the electron-builder log above."
    }
}
catch {
    if (Get-Command Stop-ElementDesktopBuildWithError -ErrorAction SilentlyContinue) {
        Stop-ElementDesktopBuildWithError -ErrorRecord $_ -NoWait:$NoWait
    }

    Write-Host $_.Exception.Message -ForegroundColor Red
    if (-not $NoWait) {
        Read-Host "Нажмите Enter для выхода"
    }
    exit 1
}