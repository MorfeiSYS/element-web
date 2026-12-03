# Element Desktop local Windows build helpers (shared).
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

Set-StrictMode -Version Latest

function Show-ElementDesktopBuildError {
    param(
        [Parameter(Mandatory)]
        $ErrorRecord
    )

    Write-Host ""
    Write-Host "========== ОШИБКА СБОРКИ ==========" -ForegroundColor Red
    Write-Host $ErrorRecord.Exception.Message -ForegroundColor Red

    if ($ErrorRecord.ErrorDetails -and $ErrorRecord.ErrorDetails.Message) {
        Write-Host ""
        Write-Host $ErrorRecord.ErrorDetails.Message -ForegroundColor Red
    }

    if ($ErrorRecord.InvocationInfo -and $ErrorRecord.InvocationInfo.PositionMessage) {
        Write-Host ""
        Write-Host $ErrorRecord.InvocationInfo.PositionMessage -ForegroundColor DarkRed
    }

    if ($ErrorRecord.ScriptStackTrace) {
        Write-Host ""
        Write-Host $ErrorRecord.ScriptStackTrace -ForegroundColor DarkRed
    }
}

function Wait-AfterElementDesktopBuildFailure {
    param([switch] $NoWait)

    if ($NoWait) {
        return
    }

    if ($env:CI -eq "true" -or $env:GITHUB_ACTIONS -eq "true") {
        return
    }

    Write-Host ""
    Write-Host "Скопируйте текст ошибки выше и нажмите Enter, чтобы закрыть окно." -ForegroundColor Yellow

    try {
        if ([Console]::IsInputRedirected) {
            return
        }
        [void][Console]::ReadLine()
    }
    catch {
        Read-Host "Нажмите Enter для выхода"
    }
}

function Stop-ElementDesktopBuildWithError {
    param(
        [Parameter(Mandatory)]
        $ErrorRecord,
        [switch] $NoWait
    )

    Show-ElementDesktopBuildError -ErrorRecord $ErrorRecord
    Wait-AfterElementDesktopBuildFailure -NoWait:$NoWait
    exit 1
}

function Get-ElementDesktopRepoRoot {
    param(
        [string] $StartPath = $PSScriptRoot
    )

    $desktopScripts = (Resolve-Path -LiteralPath $StartPath).Path
    $desktopDir = (Resolve-Path -LiteralPath (Join-Path $desktopScripts "..\\..")).Path
    $repoRoot = (Resolve-Path -LiteralPath (Join-Path $desktopDir "..\\..")).Path
    return $repoRoot
}

function Resolve-PnpmCommand {
    param([string] $ExplicitPath)

    if ($ExplicitPath -and (Test-Path -LiteralPath $ExplicitPath)) {
        return (Resolve-Path -LiteralPath $ExplicitPath).Path
    }

    if ($env:PNPM -and (Test-Path -LiteralPath $env:PNPM)) {
        return (Resolve-Path -LiteralPath $env:PNPM).Path
    }

    $localPnpm = Join-Path $env:LOCALAPPDATA "pnpm\\bin\\pnpm.cmd"
    if (Test-Path -LiteralPath $localPnpm) {
        return $localPnpm
    }

    $onPath = Get-Command pnpm -ErrorAction SilentlyContinue
    if ($onPath) {
        return $onPath.Source
    }

    throw "pnpm not found. Install pnpm or pass -PnpmCommand."
}

function Invoke-RepoCommand {
    param(
        [Parameter(Mandatory)]
        [string] $Pnpm,
        [Parameter(Mandatory)]
        [string] $WorkingDirectory,
        [Parameter(Mandatory)]
        [string[]] $Arguments,
        [hashtable] $Environment = @{}
    )

    $previous = @{}
    foreach ($key in $Environment.Keys) {
        # StrictMode: do not use (Get-Item Env:...).Value when the variable is unset.
        $previous[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
        Set-Item -Path "Env:$key" -Value $Environment[$key]
    }

    try {
        Push-Location -LiteralPath $WorkingDirectory
        Write-Host ">> $Pnpm $($Arguments -join ' ')" -ForegroundColor Cyan
        & $Pnpm @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "Command failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
        foreach ($key in $Environment.Keys) {
            if ($null -eq $previous[$key]) {
                Remove-Item -Path "Env:$key" -ErrorAction SilentlyContinue
            }
            else {
                Set-Item -Path "Env:$key" -Value $previous[$key]
            }
        }
    }
}

function Invoke-NativeCommand {
    param(
        [Parameter(Mandatory)]
        [string] $WorkingDirectory,
        [Parameter(Mandatory)]
        [string] $FilePath,
        [Parameter(Mandatory)]
        [string[]] $Arguments
    )

    Push-Location -LiteralPath $WorkingDirectory
    try {
        Write-Host ">> $FilePath $($Arguments -join ' ')" -ForegroundColor Cyan
        & $FilePath @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "Command failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
    }
}

function Get-ElementDesktopConfigDir {
    param(
        [Parameter(Mandatory)]
        [string] $DesktopDir,
        [ValidateSet("release", "nightly", "develop")]
        [string] $Profile = "release"
    )

    $configDir = Join-Path $DesktopDir "element.io\\$Profile"
    if (-not (Test-Path -LiteralPath $configDir)) {
        throw "Config profile not found: $configDir"
    }

    $configJson = Join-Path $configDir "config.json"
    $buildJson = Join-Path $configDir "build.json"
    if (-not (Test-Path -LiteralPath $configJson)) {
        throw "Missing config.json in $configDir"
    }
    if (-not (Test-Path -LiteralPath $buildJson)) {
        throw "Missing build.json in $configDir"
    }

    return @{
        ConfigDir = $configDir
        ConfigJson = $configJson
        BuildJson = $buildJson
    }
}

function Sync-ElementWebappToDesktop {
    param(
        [Parameter(Mandatory)]
        [string] $RepoRoot,
        [Parameter(Mandatory)]
        [string] $ConfigJson
    )

    $webWebapp = Join-Path $RepoRoot "apps\\web\\webapp"
    $desktopWebapp = Join-Path $RepoRoot "apps\\desktop\\webapp"

    if (-not (Test-Path -LiteralPath $webWebapp)) {
        throw "Production webapp not found. Run Build-WebForDesktop.ps1 first: $webWebapp"
    }

    if (Test-Path -LiteralPath $desktopWebapp) {
        Remove-Item -LiteralPath $desktopWebapp -Recurse -Force
    }

    Copy-Item -LiteralPath $webWebapp -Destination $desktopWebapp -Recurse -Force
    Copy-Item -LiteralPath $ConfigJson -Destination (Join-Path $desktopWebapp "config.json") -Force
}

function New-ElementWebappAsar {
    param(
        [Parameter(Mandatory)]
        [string] $Pnpm,
        [Parameter(Mandatory)]
        [string] $DesktopDir
    )

    Invoke-RepoCommand -Pnpm $Pnpm -WorkingDirectory $DesktopDir -Arguments @("run", "asar-webapp")
}