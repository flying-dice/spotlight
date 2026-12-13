@echo off
setlocal DisableDelayedExpansion
set "ps=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
set "installer=%~dp0install.ps1"
set "scratch="
set "digest=9C81F2F9AFCD0D3C29F44FD3AEB289FBDCCD76C9D1F42A173D17ADE925796049"
if exist "%installer%" goto verify

rem A standalone CMD bootstraps the matching PowerShell installer.
set "scratch=%TEMP%\spotlight-%RANDOM%-%RANDOM%-%RANDOM%"
mkdir "%scratch%" || exit /b 1
set "installer=%scratch%\install.ps1"
"%ps%" -NoProfile -Command "$ErrorActionPreference='Stop'; Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/flying-dice/spotlight/releases/download/v0.1.2/install.ps1' -OutFile $env:installer"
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
