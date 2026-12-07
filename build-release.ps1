# build-release.ps1 — release archive builder
$ErrorActionPreference = 'Stop'
$version = 'v1.2'
$projectName = 'tender-compare'
$releaseFolder = ".\releases\${projectName}-${version}"
$sourceFolder = "$releaseFolder\$projectName"

# Cleanup previous builds
if (Test-Path $releaseFolder) { Remove-Item -Recurse -Force $releaseFolder }
if (Test-Path ".\releases\${projectName}-${version}.zip") { Remove-Item ".\releases\${projectName}-${version}.zip" }
if (Test-Path ".\releases\${projectName}-${version}.7z") { Remove-Item ".\releases\${projectName}-${version}.7z" }

# Exclusions
$exclude = @('.git', 'node_modules', 'backups', 'db\tender.sqlite', 'tools', 'tests', 'roadmap.md', '.DS_Store', 'Thumbs.db', 'build-release.ps1', 'releases', 'main.go', 'go.mod', 'go.sum', 'internal', 'tender-compare.exe', 'tender.sqlite', 'dev-go.sqlite', 'build-go.ps1')

# Create structure
New-Item -ItemType Directory -Force -Path $sourceFolder | Out-Null

# Copy files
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

Write-Host "OK: Sources copied to $sourceFolder"

# Create releases folder if missing
if (!(Test-Path ".\releases")) { New-Item -ItemType Directory -Force -Path ".\releases" | Out-Null }

# Build ZIP
Compress-Archive -Path $sourceFolder -DestinationPath ".\releases\${projectName}-${version}.zip" -Force
Write-Host "OK: ZIP created: .\releases\${projectName}-${version}.zip"

# Build 7Z (if 7-Zip installed)
$sevenZip = "C:\Program Files\7-Zip\7z.exe"
if (Test-Path $sevenZip) {
    & $sevenZip a -t7z ".\releases\${projectName}-${version}.7z" "$sourceFolder\*" -mx=9 | Out-Null
    Write-Host "OK: 7Z created: .\releases\${projectName}-${version}.7z"
} else {
    Write-Warning "7-Zip not found. Install 7-Zip or use ZIP only."
}

# Cleanup temp folder
Remove-Item -Recurse -Force $releaseFolder
Write-Host "OK: Temp folder removed"
Write-Host "`nRelease ready!"
