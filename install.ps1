#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidatePattern('^(latest|v?[0-9]+\.[0-9]+\.[0-9]+)$')]
    [string]$Version = 'latest',
    [ValidateNotNullOrEmpty()][string]$InstallDir = "$HOME\.local\bin",
    [ValidateNotNullOrEmpty()][string]$SourceDir
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$architecture = $env:PROCESSOR_ARCHITEW6432
if (!$architecture) { $architecture = $env:PROCESSOR_ARCHITECTURE }
if ($env:OS -ne 'Windows_NT' -or $architecture -ne 'AMD64') {
    throw 'This installer requires Windows x64.'
}
$asset = 'demoscript-windows-x64.exe'
$releases = 'https://github.com/flying-dice/demoscript/releases'
$base = if ($Version -eq 'latest') {
    "$releases/latest/download"
} else {
    "$releases/download/v$($Version -replace '^v', '')"
}

function Get-ReleaseFile([string]$Name, [string]$Destination) {
    if ($SourceDir) {
        Copy-Item -LiteralPath (Join-Path $SourceDir $Name) -Destination $Destination
    } else {
        Invoke-WebRequest -UseBasicParsing -Uri "$base/$Name" -OutFile $Destination
    }
}

$bin = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InstallDir)
$target = Join-Path $bin 'demoscript.exe'
$stage = New-Item -ItemType Directory -Path (Join-Path $bin ".demoscript.$([guid]::NewGuid())") -Force
try {
    $candidate = Join-Path $stage $asset
    Get-ReleaseFile "$asset.sha256" "$candidate.sha256"
    Get-ReleaseFile $asset $candidate
    $expected = (Get-Content -Raw -LiteralPath "$candidate.sha256").Trim()
    if ($expected -ne (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash) {
        throw "SHA-256 checksum mismatch for $asset"
    }

    if ([IO.File]::Exists($target)) {
        [IO.File]::Replace($candidate, $target, (Join-Path $stage 'previous.exe'))
    } else {
        [IO.File]::Move($candidate, $target)
    }
    Write-Output "Installed $target"
    Write-Output "Add $bin to PATH if needed."
} finally {
    Remove-Item -LiteralPath $stage.FullName -Recurse -Force
}
