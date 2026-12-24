# Mengompilasi EA lalu menerbitkannya ke apps/web/public/ea beserta manifest dan hash.
param([string]$MetaEditor = "$env:ProgramFiles\MetaTrader 5\MetaEditor64.exe", [switch]$PublishOnly)
# Build kompilator dicatat pada setiap rilis.
$ErrorActionPreference = "Stop"
$src = Join-Path $PSScriptRoot "TradeLogix.mq5"
$ex5 = Join-Path $PSScriptRoot "TradeLogix.ex5"
$out = Join-Path $PSScriptRoot "..\..\apps\web\public\ea"
if (-not $PublishOnly) {
  $log = Join-Path $PSScriptRoot "compile.log"
  $started = Get-Date
  Start-Process $MetaEditor -ArgumentList "/compile:`"$src`"", "/log:`"$log`"" -Wait
  $result = Get-Content $log -Encoding Unicode | Select-String "Result:"
  Write-Output $result
  if ($result -notmatch "0 errors" -or (Get-Item $ex5).LastWriteTime -lt $started) { throw "Kompilasi gagal. Baca $log" }
}
New-Item -ItemType Directory -Force $out | Out-Null
$files = [ordered]@{}
foreach ($f in $src, $ex5) {
  Copy-Item $f $out -Force
  $files[(Split-Path $f -Leaf)] = [ordered]@{ sha256 = (Get-FileHash $f -Algorithm SHA256).Hash.ToLower(); bytes = (Get-Item $f).Length }
}
$version = [regex]::Match((Get-Content $src -Raw), '#define EA_VERSION\s+"([^"]+)"').Groups[1].Value
$json = [ordered]@{ version = $version; compilerBuild = (Get-Item $MetaEditor).VersionInfo.FileVersion; files = $files } | ConvertTo-Json -Depth 4
[IO.File]::WriteAllText((Join-Path $out "manifest.json"), $json + "`n")
Write-Output "Terbit: versi $version"
