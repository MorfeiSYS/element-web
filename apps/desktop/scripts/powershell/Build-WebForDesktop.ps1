<#
.SYNOPSIS
    Builds Element Web (production) and stages it for Element Desktop.

.DESCRIPTION
    Compiles workspace dependencies, runs webpack in apps/web, copies the output to
    apps/desktop/webapp, applies element.io config.json, and packs webapp.asar.

    Run Build-DesktopInstaller.ps1 afterward to produce the Windows installer.

    Prefer Build-WebForDesktop.cmd when double-clicking so the window stays open on failure.

.PARAMETER NoWait
    Exit immediately on error (CI/automation). Default: wait for Enter after a failure.

.EXAMPLE
    .\Build-WebForDesktop.ps1

.EXAMPLE
    .\Build-WebForDesktop.cmd -EnsureDependencies
#>
[CmdletBinding()]
param(
    [string] $RepoRoot,
    [ValidateSet("release", "nightly", "develop")]
    [string] $Profile = "release",
    [switch] $SkipSharedPackages,
    [switch] $SkipAsar,
    [switch] $EnsureDependencies,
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
    $webDir = Join-Path $RepoRoot "apps\\web"
    $config = Get-ElementDesktopConfigDir -DesktopDir $desktopDir -Profile $Profile

    Write-Host "Repo:    $RepoRoot"
    Write-Host "Profile: $Profile"
    Write-Host "Config:  $($config.ConfigJson)"

    if ($EnsureDependencies -or -not (Test-Path -LiteralPath (Join-Path $RepoRoot "node_modules"))) {
        Write-Host "`n=== Installing workspace dependencies ===" -ForegroundColor Yellow
        Invoke-RepoCommand -Pnpm $pnpm -WorkingDirectory $RepoRoot -Arguments @(
            "install", "--ignore-scripts"
        )
        Invoke-NativeCommand -WorkingDirectory $RepoRoot -FilePath "node" -Arguments @(
            "scripts/pnpm-link.ts"
        )
    }

    if (-not $SkipSharedPackages) {
        Write-Host "`n=== Building shared-utils ===" -ForegroundColor Yellow
        $sharedUtils = Join-Path $RepoRoot "packages\\shared-utils"
        Invoke-RepoCommand -Pnpm $pnpm -WorkingDirectory $sharedUtils -Arguments @(
            "exec", "vite", "build"
        )

        Write-Host "`n=== Building web-shared-components ===" -ForegroundColor Yellow
        Invoke-RepoCommand -Pnpm $pnpm -WorkingDirectory $RepoRoot -Arguments @(
            "--filter", "@element-hq/web-shared-components", "build"
        ) -Environment @{
            NX_NATIVE_TASK_HASHER = "false"
        }
    }

    Write-Host "`n=== Building element-web (webpack production) ===" -ForegroundColor Yellow
    Invoke-NativeCommand -WorkingDirectory $webDir -FilePath $pnpm -Arguments @(
        "exec", "webpack-cli", "--mode", "production"
    )

    Write-Host "`n=== Staging webapp for desktop ===" -ForegroundColor Yellow
    Sync-ElementWebappToDesktop -RepoRoot $RepoRoot -ConfigJson $config.ConfigJson

    if (-not $SkipAsar) {
        Write-Host "`n=== Packing webapp.asar ===" -ForegroundColor Yellow
        New-ElementWebappAsar -Pnpm $pnpm -DesktopDir $desktopDir
    }

    Write-Host "`nDone. Next: .\Build-DesktopInstaller.ps1 -Profile $Profile" -ForegroundColor Green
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