@echo off
rem Builds the program for Windows: release\DSP-Seed-Finder.exe
setlocal
title DSP Seed Finder - build
cd /d "%~dp0"

set MISSING=
where node >nul 2>nul || call :missing "Node.js" "https://nodejs.org"
where cargo >nul 2>nul || call :missing "Rust" "https://rustup.rs"
if defined MISSING goto failed

where wasm-pack >nul 2>nul && goto ready
echo Installing wasm-pack, this takes a few minutes...
cargo install wasm-pack --locked || goto failed

:ready
echo.
echo [1/3] Libraries of the page
call npm install --no-audit --no-fund || goto failed
echo.
echo [2/3] Core for the page
call npm run build:browser || goto failed
echo.
echo [3/3] Page and program
call npm run build:native || goto failed

if not exist release mkdir release
copy /y target\release\dsp_seed.exe release\DSP-Seed-Finder.exe >nul || goto running
copy /y target\licences.txt release\LICENSES.txt >nul || goto failed

echo.
echo Done. Both files are in the folder "release":
echo   DSP-Seed-Finder.exe   the program, it needs nothing else
echo   LICENSES.txt          put it next to the program in a GitHub release
echo.
pause
exit /b 0

:missing
echo %~1 is not installed. Get it from %~2 and run this file again.
set MISSING=1
exit /b 0

:running
echo.
echo release\DSP-Seed-Finder.exe cannot be replaced. Close the program and try again.
pause
exit /b 1

:failed
echo.
echo It could not be built, see the message above.
pause
exit /b 1
