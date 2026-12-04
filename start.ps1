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

$verFile = Join-Path $root '.node-version'
$want = if (Test-Path $verFile) { (Get-Content $verFile -Raw).Trim() } else { '22.23.5' }
$wantMajor = [int]$want.Split('.')[0]
$minVersion = [version]'22.13.0'   # engines из package.json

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

# 1) собираем ВСЕ кандидаты Node с версиями и источником
function Get-NodeInfo([string]$exe, [string]$source) {
  if (-not $exe -or -not (Test-Path $exe)) { return $null }
  $ErrorActionPreference = 'Continue'   # нативный stderr не должен быть terminating error
  try {
    $v = (& $exe -v 2>$null)
    if ($LASTEXITCODE -ne 0 -or -not $v) { return $null }
    $npm = Join-Path (Split-Path $exe) 'npm.cmd'
    if (-not (Test-Path $npm)) { return $null }
    $t = $v.Trim()
    return @{ Exe = $exe; Npm = $npm; Ver = $t; Source = $source; Parsed = [version]($t -replace '^v', '') }
  } catch { return $null }
}

$cands = @()
$fnm = Get-Command fnm -ErrorAction SilentlyContinue
if ($fnm) {
  try {
    $ErrorActionPreference = 'Continue'
    $p = (& fnm exec --using=default node -p "process.execPath" 2>$null)
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -eq 0 -and $p) { $cands += , (Get-NodeInfo $p.Trim() 'fnm default') }
  } catch {}
}
$dirs = Get-ChildItem "$env:LOCALAPPDATA\fnm\node-versions" -Directory -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -match '^v\d+' } |
  Sort-Object { [version]($_.Name -replace '^v', '') } -Descending
foreach ($d in $dirs) { $cands += , (Get-NodeInfo (Join-Path $d.FullName 'installation\node.exe') 'fnm dir') }
$cands += , (Get-NodeInfo (Join-Path $root 'tools\node\node.exe') 'portable')
$sys = Get-Command node -ErrorAction SilentlyContinue
if ($sys) { $cands += , (Get-NodeInfo $sys.Source 'system PATH') }
$cands = @($cands | Where-Object { $_ })

$old   = @($cands | Where-Object { $_.Parsed -lt $minVersion })
$exact = @($cands | Where-Object { $_.Parsed.Major -eq $wantMajor -and $_.Parsed -ge $minVersion })
$newer = @($cands | Where-Object { $_.Parsed.Major -gt $wantMajor })

# 2) выбор: целевая линия -> старшая с предупреждением -> меню обновления
$node = $null
if ($exact.Count) {
  $node = $exact[0]
} elseif ($newer.Count) {
  $node = $newer[0]
  Write-Host "[внимание] Node $($node.Ver) [$($node.Source)] СТАРШЕ целевой v$want (CI и .node-version)." -ForegroundColor Yellow
  Write-Host '           Работать будет, но возможны отличия в поведении пакетов и нативных сборок.'
  Write-Host '           При странностях — поставь целевую версию через меню лаунчера.'
}
if (-not $node) {
  if ($old.Count) {
    Write-Host 'Найден только устаревший Node:' -ForegroundColor Yellow
    foreach ($o in $old) { Write-Host "  $($o.Ver) [$($o.Source)] $($o.Exe)" }
    Write-Host "Требуется >= $minVersion (целевая v$want из .node-version)."
  } else {
    Write-Host 'Node.js не найден.' -ForegroundColor Yellow
  }
  Write-Host "  [1] Скачать portable Node v$want (~30 МБ) в tools\node — без установки и админ-прав (рекомендую)"
  Write-Host "  [2] Открыть nodejs.org/dist/v$want/ — системная установка/обновление MSI (заменит старый Node)"
  Write-Host '  [3] Выход'
  $choice = Read-Host 'Выбор (1/2/3)'
  if ($choice -eq '2') { Start-Process "https://nodejs.org/dist/v$want/"; Read-Host 'Enter для выхода' | Out-Null; exit 0 }
  if ($choice -ne '1') { exit 0 }
  $zip = Join-Path $env:TEMP "node-v$want-win-x64.zip"
  $url = "https://nodejs.org/dist/v$want/node-v$want-win-x64.zip"
  Write-Host "Скачиваю $url ..."
  try {
    Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
  } catch {
    Fail "не удалось скачать Node: $($_.Exception.Message). Перезапусти и выбери [2] для системной установки."
  }
  $tools = Join-Path $root 'tools'
  New-Item -ItemType Directory -Force -Path $tools | Out-Null
  if (Test-Path (Join-Path $tools 'node')) { Remove-Item (Join-Path $tools 'node') -Recurse -Force }
  Expand-Archive -Path $zip -DestinationPath $tools -Force
  Move-Item (Join-Path $tools "node-v$want-win-x64") (Join-Path $tools 'node')
  Remove-Item $zip -Force -ErrorAction SilentlyContinue
  $node = Get-NodeInfo (Join-Path $tools 'node\node.exe') 'portable'
  if (-not $node) { Fail 'portable Node скачался, но не запускается' }
}
Write-Host "[ok] Node $($node.Ver) [$($node.Source)] -> $($node.Exe)" -ForegroundColor Green
if ($node.Source -ne 'system PATH') {
  $nd = Split-Path $node.Exe
  Write-Host 'Для ручных npm-команд в отдельном терминале добавь этот Node в PATH сессии:'
  Write-Host ('  $env:Path = "' + $nd + ';" + $env:Path')
}

# 3) зависимости: better-sqlite3 обязан грузиться именно этим Node
#    PS 5.1 + EAP Stop превращает stderr нативной команды в terminating error,
#    поэтому вокруг нативных вызовов временно снижаем EAP до Continue.
$ErrorActionPreference = 'Continue'
& $node.Exe -e "require('better-sqlite3')" 2>$null | Out-Null
$probeExit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($probeExit -ne 0) {
  Write-Host '[deps] node_modules нет или собран под другой Node — выполняю npm ci...' -ForegroundColor Yellow
$ErrorActionPreference = 'Continue'
  & $node.Npm run check
  $chkExit = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  if ($chkExit -ne 0) { Fail 'npm run check после установки зависимостей упал' }
}

# 4) vendor/driver для офлайн-тура: всегда синхронизируем сборки из node_modules
$vd  = Join-Path $root 'vendor\driver'
$src = Join-Path $root 'node_modules\driver.js\dist'
if (Test-Path $src) {
  New-Item -ItemType Directory -Force -Path $vd | Out-Null
  Copy-Item (Join-Path $src 'driver.js.iife.js') (Join-Path $vd 'driver.js') -Force
  Copy-Item (Join-Path $src 'driver.css') (Join-Path $vd 'driver.css') -Force
  $esm = Join-Path $src 'driver.module.js'
  if (Test-Path $esm) { Copy-Item $esm (Join-Path $vd 'driver.module.js') -Force }
  Write-Host '[ok] vendor/driver синхронизирован из node_modules (IIFE + ESM)' -ForegroundColor Green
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