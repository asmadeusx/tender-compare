#requires -version 5
<#
  СВОД — лаунчер: проверяет окружение, при необходимости ставит portable Node,
  зависимости и vendor, поднимает сервер и открывает браузер.
  Хранить в UTF-8 with BOM (Windows PowerShell 5.1).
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
  Write-Host "[ошибка] $msg" -ForegroundColor Red
  Write-Host 'Нажмите любую клавишу для выхода...'
  [Console]::ReadKey($true) | Out-Null
  exit 1
}

Write-Host '=== СВОД — запуск ===' -ForegroundColor Cyan

# 0) висящие серверы этого проекта (чужие node не трогаем)
try {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -match 'tender-compare' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch {}

# 1) поиск Node >= 22 с npm рядом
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
# 1a) fnm (рабочий ПК)
$fnm = Get-Command fnm -ErrorAction SilentlyContinue
if ($fnm) {
  try {
    $p = (& fnm exec --using=default node -p "process.execPath" 2>$null)
    if ($LASTEXITCODE -eq 0 -and $p) { $node = Test-Node $p.Trim() }
  } catch {}
}
# 1b) каталог fnm
if (-not $node) {
  $dirs = Get-ChildItem "$env:LOCALAPPDATA\fnm\node-versions" -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^v\d+' } |
    Sort-Object { [version]($_.Name -replace '^v', '') } -Descending
  foreach ($d in $dirs) {
    $node = Test-Node (Join-Path $d.FullName 'installation\node.exe')
    if ($node) { break }
  }
}
# 1c) portable в tools\node
if (-not $node) { $node = Test-Node (Join-Path $root 'tools\node\node.exe') }
# 1d) системный PATH
if (-not $node) {
  $sys = Get-Command node -ErrorAction SilentlyContinue
  if ($sys) { $node = Test-Node $sys.Source }
}

# 2) Node нет — интерактивно предлагаем portable
if (-not $node) {
  $verFile = Join-Path $root '.node-version'
  $ver = if (Test-Path $verFile) { (Get-Content $verFile -Raw).Trim() } else { '22.23.5' }
  Write-Host 'Node.js 22+ не найден.' -ForegroundColor Yellow
  Write-Host "  [1] Скачать portable Node v$ver (~30 МБ) в tools\node — без установки и админ-прав (рекомендую)"
  Write-Host "  [2] Открыть nodejs.org — установлю системно сам"
  Write-Host '  [3] Выход'
  $choice = Read-Host 'Выбор (1/2/3)'
  if ($choice -eq '2') { Start-Process "https://nodejs.org/dist/v$ver/"; Read-Host 'Enter для выхода' | Out-Null; exit 0 }
  if ($choice -ne '1') { exit 0 }
  $zip = Join-Path $env:TEMP "node-v$ver-win-x64.zip"
  $url = "https://nodejs.org/dist/v$ver/node-v$ver-win-x64.zip"
  Write-Host "Скачиваю $url ..."
  try {
    Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
  } catch {
    Fail "не удалось скачать Node: $($_.Exception.Message). Перезапусти и выбери [2] для ручной установки."
  }
  $tools = Join-Path $root 'tools'
  New-Item -ItemType Directory -Force -Path $tools | Out-Null
  if (Test-Path (Join-Path $tools 'node')) { Remove-Item (Join-Path $tools 'node') -Recurse -Force }
  Expand-Archive -Path $zip -DestinationPath $tools -Force
  Move-Item (Join-Path $tools "node-v$ver-win-x64") (Join-Path $tools 'node')
  Remove-Item $zip -Force -ErrorAction SilentlyContinue
  $node = Test-Node (Join-Path $tools 'node\node.exe')
  if (-not $node) { Fail 'portable Node скачался, но не запускается' }
}
Write-Host "[ok] Node $($node.Ver) -> $($node.Exe)" -ForegroundColor Green

# 3) зависимости: better-sqlite3 обязан грузиться именно этим Node
& $node.Exe -e "require('better-sqlite3')" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host '[deps] node_modules нет или собран под другой Node — выполняю npm ci...' -ForegroundColor Yellow
  & $node.Npm ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Fail 'npm ci завершился с ошибкой' }
}

# 4) vendor/driver для офлайн-тура:自愈 из node_modules
$vd  = Join-Path $root 'vendor\driver'
$src = Join-Path $root 'node_modules\driver.js\dist'
if ((Test-Path $src) -and -not (Test-Path (Join-Path $vd 'driver.js'))) {
  New-Item -ItemType Directory -Force -Path $vd | Out-Null
  Copy-Item (Join-Path $src 'driver.js.iife.js') (Join-Path $vd 'driver.js') -Force
  Copy-Item (Join-Path $src 'driver.css') (Join-Path $vd 'driver.css') -Force
  Write-Host '[ok] vendor/driver восстановлен из node_modules' -ForegroundColor Green
}

# 5) порт должен быть свободен (свои хвосты уже убиты в шаге 0)
$busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($busy) { Fail "порт $port занят посторонним процессом (PID $($busy[0].OwningProcess)). Освободите его и повторите." }

# 6) сервер + браузер + остановка по клавише
Write-Host "[старт] сервер на $base"
$proc = Start-Process -FilePath $node.Exe -ArgumentList 'server.js' -WorkingDirectory $root -PassThru -NoNewWindow
try {
  $ready = $false
  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 1
    try { Invoke-RestMethod "$base/api/health" -TimeoutSec 2 | Out-Null; $ready = $true; break } catch {}
  }
  if (-not $ready) { Write-Host '[warn] сервер не ответил за 15 с — открываю браузер всё равно' -ForegroundColor Yellow }
  Start-Process $base
  Write-Host '[готово] приложение запущено. Окно можно свернуть.' -ForegroundColor Green
  Write-Host 'Нажмите любую клавишу здесь, чтобы остановить сервер.'
  [Console]::ReadKey($true) | Out-Null
} finally {
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
}
exit 0