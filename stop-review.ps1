$ErrorActionPreference = 'SilentlyContinue'
$pidFile = Join-Path $PSScriptRoot 'data\server.pid'

if (-not (Test-Path $pidFile)) {
  Write-Host '[提示] 未检测到后台运行的审图服务（server.pid 不存在）。' -ForegroundColor Yellow
  exit 0
}

$savedPid = [int]((Get-Content $pidFile -Raw).Trim())
$proc = Get-Process -Id $savedPid -ErrorAction SilentlyContinue

if ($proc -and $proc.ProcessName -eq 'node') {
  Stop-Process -Id $savedPid -Force
  Write-Host "[已停止] 审图工作台后台服务已关闭 (PID: $savedPid)。" -ForegroundColor Green
} else {
  Write-Host "[提示] 进程 $savedPid 已不在运行。" -ForegroundColor Yellow
}

Remove-Item -Path $pidFile -Force -ErrorAction SilentlyContinue
