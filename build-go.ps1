$ErrorActionPreference = 'Stop'
$version = 'v2.0-preview'

Write-Host "Building Go binary..."
go build -mod=mod -ldflags "-s -w" -o tender-compare.exe .

if (!(Test-Path "releases")) { New-Item -ItemType Directory -Force -Path "releases" | Out-Null }
Move-Item tender-compare.exe releases\tender-compare-$version.exe -Force

Write-Host "OK: releases\tender-compare-$version.exe"