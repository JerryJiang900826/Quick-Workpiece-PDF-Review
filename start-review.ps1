param(
  [switch]$Lan,
  [switch]$Dev,
  [switch]$Background,
  [int]$Port = 3000,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$env:PORT = "$Port"
if ($Lan) {
  $env:HOST = '0.0.0.0'
} else {
  $env:HOST = '127.0.0.1'
}

if ($Dev) {
  $env:NODE_ENV = 'development'
} else {
  $env:NODE_ENV = 'production'
  if (-not (Test-Path (Join-Path $PSScriptRoot 'dist\index.html'))) {
    Write-Host '[启动] 正在构建前端生产产物（仅首次执行，构建后页面秒开）...' -ForegroundColor Cyan
    npm run build
  }
}

$openUrl = "http://127.0.0.1:$Port"
$dataDir = Join-Path $PSScriptRoot 'data'
if (-not (Test-Path $dataDir)) {
  New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
}
$pidFile = Join-Path $dataDir 'server.pid'
$outLog = Join-Path $dataDir 'server.log'
$errLog = Join-Path $dataDir 'server.err.log'

# If already running on this port, open browser directly without spawning duplicate server
try {
  $existing = Invoke-RestMethod -Uri "$openUrl/api/health" -TimeoutSec 2
  if ($existing.ok) {
    Write-Host "[提示] 审图工作台已在后台运行: $openUrl" -ForegroundColor Green
    if (-not $NoBrowser) {
      Start-Process $openUrl
    }
    exit 0
  }
} catch {}

if ($Background) {
  $proc = Start-Process -FilePath 'node.exe' `
    -ArgumentList '--import', 'tsx', 'server.ts' `
    -WorkingDirectory $PSScriptRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog `
    -PassThru

  Set-Content -Path $pidFile -Value $proc.Id -Encoding ASCII

  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 300
    try {
      $resp = Invoke-RestMethod -Uri "$openUrl/api/health" -TimeoutSec 2
      if ($resp.ok) {
        $ready = $true
        break
      }
    } catch {}
  }

  if (-not $ready) {
    Write-Host "[错误] 服务启动超时，请查看日志: $errLog" -ForegroundColor Red
    exit 1
  }

  Write-Host "[成功] 审图工作台已在后台静默启动 (PID: $($proc.Id)) -> $openUrl" -ForegroundColor Green
  if (-not $NoBrowser) {
    Start-Process $openUrl
  }
  exit 0
}

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  机械设计 PDF 快捷审图工作台（agy CLI 驱动）" -ForegroundColor Cyan
Write-Host "  运行模式: $env:NODE_ENV（前台模式）" -ForegroundColor Gray
Write-Host "  本机地址: $openUrl" -ForegroundColor Green
if ($Lan) {
  $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object -ExpandProperty IPAddress
  foreach ($ip in $ips) {
    Write-Host "  局域网地址: http://${ip}:$Port" -ForegroundColor Yellow
  }
}
Write-Host "  停止服务请按 Ctrl+C" -ForegroundColor DarkGray
Write-Host "==================================================" -ForegroundColor Cyan

if (-not $NoBrowser) {
  Start-Job -ScriptBlock {
    param($url)
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 400
      try {
        $resp = Invoke-WebRequest -Uri "$url/api/health" -UseBasicParsing -TimeoutSec 2
        if ($resp.StatusCode -eq 200) {
          Start-Process $url
          break
        }
      } catch {}
    }
  } -ArgumentList $openUrl | Out-Null
}

node --import tsx server.ts
