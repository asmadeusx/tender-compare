$ErrorActionPreference = 'Stop'
$version = 'v2.0'
$projectName = 'tender-compare'
$exeName = "$projectName.exe"

Write-Host "Building Go binary..."
go build -ldflags "-s -w" -o $exeName .

if (!(Test-Path "releases")) { New-Item -ItemType Directory -Force -Path "releases" | Out-Null }

# ZIP (встроенный PowerShell)
$zipName = "$projectName-$version-win-x64.zip"
Compress-Archive -Path $exeName, "README.md", "LICENSE" -DestinationPath "releases\$zipName" -Force
Write-Host "OK: releases\$zipName"

# 7Z (если установлен 7-Zip)
$sevenZip = "C:\Program Files\7-Zip\7z.exe"
if (Test-Path $sevenZip) {
    $sevenZipName = "$projectName-$version-win-x64.7z"
    & $sevenZip a -t7z "releases\$sevenZipName" $exeName README.md LICENSE -mx=9 | Out-Null
    Write-Host "OK: releases\$sevenZipName"
} else {
    Write-Warning "7-Zip not found. Install 7-Zip or use ZIP only."
}

# Убрать exe из корня после упаковки
Remove-Item $exeName -Force
Write-Host "`nGo release ready!"