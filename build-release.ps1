# build-release.ps1 — сборка релизных архивов
$ErrorActionPreference = 'Stop'
$version = 'v1.0'
$projectName = 'tender-compare'
$releaseFolder = ".\releases\${projectName}-${version}"
$sourceFolder = "$releaseFolder\$projectName"

# Очистка предыдущих сборок
if (Test-Path $releaseFolder) { Remove-Item -Recurse -Force $releaseFolder }
if (Test-Path ".\releases\${projectName}-${version}.zip") { Remove-Item ".\releases\${projectName}-${version}.zip" }
if (Test-Path ".\releases\${projectName}-${version}.7z") { Remove-Item ".\releases\${projectName}-${version}.7z" }

# Исключения
$exclude = @('.git', 'node_modules', 'backups', 'db\tender.sqlite', 'tools', 'tests', 'roadmap.md', '.DS_Store', 'Thumbs.db', 'build-release.ps1', 'releases')

# Создание структуры
New-Item -ItemType Directory -Force -Path $sourceFolder | Out-Null

# Копирование файлов
Get-ChildItem -Path . -Recurse | Where-Object {
    $path = $_.FullName.Substring((Get-Location).Path.Length + 1)
    $skip = $false
    foreach ($ex in $exclude) {
        if ($path -like "$ex*" -or $path -like "*\$ex*") { $skip = $true; break }
    }
    if ($_.PSIsContainer -and $_.Name -eq 'backups') { $skip = $true }
    if ($_.PSIsContainer -and $_.Name -eq 'node_modules') { $skip = $true }
    if ($_.PSIsContainer -and $_.Name -eq '.git') { $skip = $true }
    if ($_.PSIsContainer -and $_.Name -eq 'tools') { $skip = $true }
    if ($_.PSIsContainer -and $_.Name -eq 'tests') { $skip = $true }
    if ($_.PSIsContainer -and $_.Name -eq 'releases') { $skip = $true }
    -not $skip
} | ForEach-Object {
    $relativePath = $_.FullName.Substring((Get-Location).Path.Length + 1)
    $destPath = Join-Path $sourceFolder $relativePath
    if ($_.PSIsContainer) {
        New-Item -ItemType Directory -Force -Path $destPath | Out-Null
    } else {
        $destDir = Split-Path $destPath -Parent
        if (!(Test-Path $destDir)) { New-Item -ItemType Directory -Force -Path $destDir | Out-Null }
        Copy-Item $_.FullName $destPath -Force
    }
}

Write-Host "OK: Исходники скопированы в $sourceFolder"

# Создаём папку releases, если её нет
if (!(Test-Path ".\releases")) { New-Item -ItemType Directory -Force -Path ".\releases" | Out-Null }

# Сборка ZIP
Compress-Archive -Path $sourceFolder -DestinationPath ".\releases\${projectName}-${version}.zip" -Force
Write-Host "OK: ZIP создан: .\releases\${projectName}-${version}.zip"

# Сборка 7Z (если установлен 7-Zip)
$sevenZip = "C:\Program Files\7-Zip\7z.exe"
if (Test-Path $sevenZip) {
    & $sevenZip a -t7z ".\releases\${projectName}-${version}.7z" "$sourceFolder\*" -mx=9 | Out-Null
    Write-Host "OK: 7Z создан: .\releases\${projectName}-${version}.7z"
} else {
    Write-Warning "7-Zip не найден. Установите 7-Zip или используйте только ZIP."
}

# Очистка временной папки
Remove-Item -Recurse -Force $releaseFolder
Write-Host "OK: Временная папка удалена"
Write-Host "`nРелиз готов!"