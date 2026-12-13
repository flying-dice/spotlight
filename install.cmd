@echo off
setlocal DisableDelayedExpansion
set "ps=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
set "installer=%~dp0install.ps1"
set "scratch="
set "digest=F0B3745452C18B688B691AC287D071F83B317895540FDC96CE8B4FE180CFA751"
if exist "%installer%" goto verify

rem A standalone CMD bootstraps the matching PowerShell installer.
set "scratch=%TEMP%\demoscript-%RANDOM%-%RANDOM%-%RANDOM%"
mkdir "%scratch%" || exit /b 1
set "installer=%scratch%\install.ps1"
"%ps%" -NoProfile -Command "$ErrorActionPreference='Stop'; Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/flying-dice/demoscript/releases/download/v0.1.0/install.ps1' -OutFile $env:installer"
if errorlevel 1 goto failed

:verify
"%ps%" -NoProfile -Command "$ErrorActionPreference='Stop'; if ((Get-FileHash -LiteralPath $env:installer -Algorithm SHA256).Hash -ne $env:digest) { throw 'install.ps1 checksum mismatch' }"
if errorlevel 1 goto failed
"%ps%" -NoProfile -ExecutionPolicy Bypass -File "%installer%" %*
set "result=%errorlevel%"
goto cleanup

:failed
set "result=1"
:cleanup
if defined scratch del /q "%installer%" 2>nul
if defined scratch rmdir "%scratch%"
exit /b %result%
