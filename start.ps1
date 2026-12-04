#requires -version 5
<#
  РЎР’РћР” вЂ” Р»Р°СѓРЅС‡РµСЂ: РїСЂРѕРІРµСЂСЏРµС‚ РѕРєСЂСѓР¶РµРЅРёРµ, РїСЂРё РЅРµРѕР±С…РѕРґРёРјРѕСЃС‚Рё СЃС‚Р°РІРёС‚ portable Node,
  Р·Р°РІРёСЃРёРјРѕСЃС‚Рё Рё vendor, РїРѕРґРЅРёРјР°РµС‚ СЃРµСЂРІРµСЂ Рё РѕС‚РєСЂС‹РІР°РµС‚ Р±СЂР°СѓР·РµСЂ.
  РҐСЂР°РЅРёС‚СЊ РІ UTF-8 with BOM (Windows PowerShell 5.1).
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$root = $PSScriptRoot
Set-Location $root
$port = 8787
$base = "http://127.0.0.1:$port"

function Fail([string]$msg) {
  Write-Host "[РѕС€РёР±РєР°] $msg" -ForegroundColor Red
  Write-Host 'РќР°Р¶РјРёС‚Рµ Р»СЋР±СѓСЋ РєР»Р°РІРёС€Сѓ РґР»СЏ РІС‹С…РѕРґР°...'
  [Console]::ReadKey($true) | Out-Null
  exit 1
}

Write-Host '=== РЎР’РћР” вЂ” Р·Р°РїСѓСЃРє ===' -ForegroundColor Cyan

# 0) РІРёСЃСЏС‰РёРµ СЃРµСЂРІРµСЂС‹ СЌС‚РѕРіРѕ РїСЂРѕРµРєС‚Р° (С‡СѓР¶РёРµ node РЅРµ С‚СЂРѕРіР°РµРј)
try {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -match 'tender-compare' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch {}

# 1) РїРѕРёСЃРє Node >= 22 СЃ npm СЂСЏРґРѕРј
function Test-Node([string]$exe) {
  if (-not $exe -or -not (Test-Path $exe)) { return $null }
  try {
    $v = (& $exe -v 2>$null)
    if ($LASTEXITCODE -ne 0 -or -not $v) { return $null }
    $major = [int](($v -replace '^v', '').Split('.')[0])
    if ($major -lt 22) { return $null }
    $npm = Join-Path (Split-Path $exe) 'npm.cmd'
    if (-not (Test-Path $npm)) { return $null }
    return @{ Exe = $exe; Npm = $npm; Ver = $v }
  } catch { return $null }
}

$node = $null
# 1a) fnm (СЂР°Р±РѕС‡РёР№ РџРљ)
$fnm = Get-Command fnm -ErrorAction SilentlyContinue
if ($fnm) {
  try {
    $p = (& fnm exec --using=default node -p "process.execPath" 2>$null)
    if ($LASTEXITCODE -eq 0 -and $p) { $node = Test-Node $p.Trim() }
  } catch {}
}
# 1b) РєР°С‚Р°Р»РѕРі fnm
if (-not $node) {
  $dirs = Get-ChildItem "$env:LOCALAPPDATA\fnm\node-versions" -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^v\d+' } |
    Sort-Object { [version]($_.Name -replace '^v', '') } -Descending
  foreach ($d in $dirs) {
    $node = Test-Node (Join-Path $d.FullName 'installation\node.exe')
    if ($node) { break }
  }
}
# 1c) portable РІ tools\node
if (-not $node) { $node = Test-Node (Join-Path $root 'tools\node\node.exe') }
# 1d) СЃРёСЃС‚РµРјРЅС‹Р№ PATH
if (-not $node) {
  $sys = Get-Command node -ErrorAction SilentlyContinue
  if ($sys) { $node = Test-Node $sys.Source }
}

# 2) Node РЅРµС‚ вЂ” РёРЅС‚РµСЂР°РєС‚РёРІРЅРѕ РїСЂРµРґР»Р°РіР°РµРј portable
if (-not $node) {
  $verFile = Join-Path $root '.node-version'
  $ver = if (Test-Path $verFile) { (Get-Content $verFile -Raw).Trim() } else { '22.23.5' }
  Write-Host 'Node.js 22+ РЅРµ РЅР°Р№РґРµРЅ.' -ForegroundColor Yellow
  Write-Host "  [1] РЎРєР°С‡Р°С‚СЊ portable Node v$ver (~30 РњР‘) РІ tools\node вЂ” Р±РµР· СѓСЃС‚Р°РЅРѕРІРєРё Рё Р°РґРјРёРЅ-РїСЂР°РІ (СЂРµРєРѕРјРµРЅРґСѓСЋ)"
  Write-Host "  [2] РћС‚РєСЂС‹С‚СЊ nodejs.org вЂ” СѓСЃС‚Р°РЅРѕРІР»СЋ СЃРёСЃС‚РµРјРЅРѕ СЃР°Рј"
  Write-Host '  [3] Р’С‹С…РѕРґ'
  $choice = Read-Host 'Р’С‹Р±РѕСЂ (1/2/3)'
  if ($choice -eq '2') { Start-Process "https://nodejs.org/dist/v$ver/"; Read-Host 'Enter РґР»СЏ РІС‹С…РѕРґР°' | Out-Null; exit 0 }
  if ($choice -ne '1') { exit 0 }
  $zip = Join-Path $env:TEMP "node-v$ver-win-x64.zip"
  $url = "https://nodejs.org/dist/v$ver/node-v$ver-win-x64.zip"
  Write-Host "РЎРєР°С‡РёРІР°СЋ $url ..."
  try {
    Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
  } catch {
    Fail "РЅРµ СѓРґР°Р»РѕСЃСЊ СЃРєР°С‡Р°С‚СЊ Node: $($_.Exception.Message). РџРµСЂРµР·Р°РїСѓСЃС‚Рё Рё РІС‹Р±РµСЂРё [2] РґР»СЏ СЂСѓС‡РЅРѕР№ СѓСЃС‚Р°РЅРѕРІРєРё."
  }
  $tools = Join-Path $root 'tools'
  New-Item -ItemType Directory -Force -Path $tools | Out-Null
  if (Test-Path (Join-Path $tools 'node')) { Remove-Item (Join-Path $tools 'node') -Recurse -Force }
  Expand-Archive -Path $zip -DestinationPath $tools -Force
  Move-Item (Join-Path $tools "node-v$ver-win-x64") (Join-Path $tools 'node')
  Remove-Item $zip -Force -ErrorAction SilentlyContinue
  $node = Test-Node (Join-Path $tools 'node\node.exe')
  if (-not $node) { Fail 'portable Node СЃРєР°С‡Р°Р»СЃСЏ, РЅРѕ РЅРµ Р·Р°РїСѓСЃРєР°РµС‚СЃСЏ' }
}
Write-Host "[ok] Node $($node.Ver) -> $($node.Exe)" -ForegroundColor Green

# 3) Р·Р°РІРёСЃРёРјРѕСЃС‚Рё: better-sqlite3 РѕР±СЏР·Р°РЅ РіСЂСѓР·РёС‚СЊСЃСЏ РёРјРµРЅРЅРѕ СЌС‚РёРј Node
& $node.Exe -e "require('better-sqlite3')" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host '[deps] node_modules РЅРµС‚ РёР»Рё СЃРѕР±СЂР°РЅ РїРѕРґ РґСЂСѓРіРѕР№ Node вЂ” РІС‹РїРѕР»РЅСЏСЋ npm ci...' -ForegroundColor Yellow
  & $node.Npm ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Fail 'npm ci Р·Р°РІРµСЂС€РёР»СЃСЏ СЃ РѕС€РёР±РєРѕР№' }
}

# 4) vendor/driver РґР»СЏ РѕС„Р»Р°Р№РЅ-С‚СѓСЂР°:и‡Єж„€ РёР· node_modules
$vd  = Join-Path $root 'vendor\driver'
$src = Join-Path $root 'node_modules\driver.js\dist'
if ((Test-Path $src) -and -not (Test-Path (Join-Path $vd 'driver.js'))) {
  New-Item -ItemType Directory -Force -Path $vd | Out-Null
  Copy-Item (Join-Path $src 'driver.js.iife.js') (Join-Path $vd 'driver.js') -Force
  Copy-Item (Join-Path $src 'driver.css') (Join-Path $vd 'driver.css') -Force
  Write-Host '[ok] vendor/driver РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅ РёР· node_modules' -ForegroundColor Green
}

# 5) РїРѕСЂС‚ РґРѕР»Р¶РµРЅ Р±С‹С‚СЊ СЃРІРѕР±РѕРґРµРЅ (СЃРІРѕРё С…РІРѕСЃС‚С‹ СѓР¶Рµ СѓР±РёС‚С‹ РІ С€Р°РіРµ 0)
$busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($busy) { Fail "РїРѕСЂС‚ $port Р·Р°РЅСЏС‚ РїРѕСЃС‚РѕСЂРѕРЅРЅРёРј РїСЂРѕС†РµСЃСЃРѕРј (PID $($busy[0].OwningProcess)). РћСЃРІРѕР±РѕРґРёС‚Рµ РµРіРѕ Рё РїРѕРІС‚РѕСЂРёС‚Рµ." }

# 6) СЃРµСЂРІРµСЂ + Р±СЂР°СѓР·РµСЂ + РѕСЃС‚Р°РЅРѕРІРєР° РїРѕ РєР»Р°РІРёС€Рµ
Write-Host "[СЃС‚Р°СЂС‚] СЃРµСЂРІРµСЂ РЅР° $base"
$proc = Start-Process -FilePath $node.Exe -ArgumentList 'server.js' -WorkingDirectory $root -PassThru -NoNewWindow
try {
  $ready = $false
  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 1
    try { Invoke-RestMethod "$base/api/health" -TimeoutSec 2 | Out-Null; $ready = $true; break } catch {}
  }
  if (-not $ready) { Write-Host '[warn] СЃРµСЂРІРµСЂ РЅРµ РѕС‚РІРµС‚РёР» Р·Р° 15 СЃ вЂ” РѕС‚РєСЂС‹РІР°СЋ Р±СЂР°СѓР·РµСЂ РІСЃС‘ СЂР°РІРЅРѕ' -ForegroundColor Yellow }
  Start-Process $base
  Write-Host '[РіРѕС‚РѕРІРѕ] РїСЂРёР»РѕР¶РµРЅРёРµ Р·Р°РїСѓС‰РµРЅРѕ. РћРєРЅРѕ РјРѕР¶РЅРѕ СЃРІРµСЂРЅСѓС‚СЊ.' -ForegroundColor Green
  Write-Host 'РќР°Р¶РјРёС‚Рµ Р»СЋР±СѓСЋ РєР»Р°РІРёС€Сѓ Р·РґРµСЃСЊ, С‡С‚РѕР±С‹ РѕСЃС‚Р°РЅРѕРІРёС‚СЊ СЃРµСЂРІРµСЂ.'
  [Console]::ReadKey($true) | Out-Null
} finally {
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
}
exit 0