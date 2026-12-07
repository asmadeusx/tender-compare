$ErrorActionPreference = 'Stop'
$version = 'v2.0'
$projectName = 'tender-compare'

Write-Host "Building Go binary..."
go build -ldflags "-s -w" -o "$projectName.exe" .

if (!(Test-Path "releases")) { New-Item -ItemType Directory -Force -Path "releases" | Out-Null }

$zipName = "$projectName-$version-win-x64.zip"
Compress-Archive -Path "$projectName.exe", "README.md", "LICENSE" -DestinationPath "releases\$zipName" -Force
Write-Host "OK: releases\$zipName"

Remove-Item "$projectName.exe" -Force