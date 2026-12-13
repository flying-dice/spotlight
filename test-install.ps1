param([Parameter(Mandatory)][string]$SourceDir)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$expected = (Get-Content -Raw -LiteralPath "$PSScriptRoot/package.json" | ConvertFrom-Json).version
$work = New-Item -ItemType Directory -Path (Join-Path $env:TEMP "test $([IO.Path]::GetRandomFileName())")
try {
    $asset = 'demoscript-windows-x64.exe'
    $broken = New-Item -ItemType Directory -Path "$work\broken"
    Copy-Item -LiteralPath (Join-Path $SourceDir "$asset.sha256") -Destination $broken
    Set-Content -LiteralPath "$broken\$asset" -Value 'damaged'

    foreach ($command in 'pwsh.exe', 'powershell.exe', "$PSScriptRoot\install.cmd") {
        $bin = Join-Path $work ([IO.Path]::GetFileNameWithoutExtension($command))
        $exe = Join-Path $bin 'demoscript.exe'
        $options = @()
        if ($command -like '*.exe') {
            $options = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$PSScriptRoot\install.ps1")
        }
        & $command @options -InstallDir $bin -SourceDir $SourceDir -Version "v$expected"
        if ($LASTEXITCODE -ne 0) { throw "Install failed via $command" }
        $version = & $exe --version
        if ($LASTEXITCODE -ne 0 -or "$version" -ne $expected) { throw "Unexpected installed version: $version" }
        $before = (Get-FileHash -LiteralPath $exe).Hash

        $output = & $command @options -InstallDir $bin -SourceDir $broken.FullName 2>&1
        if ($LASTEXITCODE -eq 0 -or "$output" -notmatch 'checksum mismatch') {
            throw "Expected checksum failure via $command. Got $output"
        }
        if ((Get-FileHash -LiteralPath $exe).Hash -ne $before) { throw "Replaced existing copy via $command" }
        # Verify the preserved installation still runs. This also lets the Actions
        # PowerShell wrapper observe its exit code after the expected rejection.
        $preserved = & $exe --version
        if ($LASTEXITCODE -ne 0 -or "$preserved" -ne $expected) {
            throw "Preserved executable failed after checksum rejection via $command"
        }
    }
} finally {
    Remove-Item -LiteralPath $work.FullName -Recurse -Force
}
