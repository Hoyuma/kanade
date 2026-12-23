# Only run on a fresh GitHub-hosted Windows VM. Never install over a user's copy.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') { throw 'Requires disposable Windows runner' }
$v = (Get-Content -Raw package.json | ConvertFrom-Json).version
$setups = @(Get-ChildItem desktop/target/release/bundle/nsis -Filter '*-setup.exe')
if ($setups.Count -ne 1) { throw 'Expected one NSIS installer' }
$setup = $setups[0].FullName
$root = Join-Path $env:RUNNER_TEMP ('kanade-' + [guid]::NewGuid())
$dest = Join-Path $root 'install'
$env:KANADE_VAULT = Join-Path $root 'Vault'
$env:KANADE_BACKUP = Join-Path $root 'backup'
$env:KANADE_TEST_PORT = '15182'
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $root 'webview'
New-Item -ItemType Directory $env:KANADE_VAULT | Out-Null
$sentinel = Join-Path $env:KANADE_VAULT 'keep.txt'
Set-Content $sentinel 'retain'
function Invoke-KanadeSetup([string]$program, [string]$arguments) {
  $p = Start-Process -FilePath $program -ArgumentList $arguments -WindowStyle Hidden -PassThru
  if (-not $p.WaitForExit(120000) -or $p.ExitCode -ne 0) { throw 'Setup failed' }
}
foreach ($pass in 1,2) {
  Invoke-KanadeSetup $setup "/S /D=$dest"
  $exe = Join-Path $dest 'kanade-desktop.exe'
  foreach ($item in 'runtime/node.exe','runtime/app/pdf.worker.min.mjs','runtime/tools/job_runner.py','runtime/tools/compose-mcp.mjs','runtime/engine/render.mjs','runtime/engine/core.wasm','runtime/kanade-core.exe','runtime/tools/studio.mjs','runtime/app/engine-render.mjs','runtime/NODE-LICENSE.txt') {
    if (-not (Test-Path (Join-Path $dest $item))) { throw "Missing $item" }
  }
  $process = Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru
  try {
    $ready = $false
    $url = 'http://127.0.0.1:15182'
    foreach ($i in 1..40) {
      Start-Sleep -Milliseconds 500
      if ($process.HasExited) { throw 'Early exit' }
      try { $ready = (Invoke-WebRequest "$url/" -TimeoutSec 2).Content -match 'main.mjs' } catch {}
      if ($ready) { break }
    }
    if (-not $ready) { throw 'No listener' }
    $state = Invoke-RestMethod "$url/vault/desktop" -Method Post -Headers @{Origin=$url; 'X-Kanade'='1'}
    if (-not $state.packaged) { throw 'Expected packaged backend' }
    Start-Sleep -Seconds 3
    if ($process.HasExited) { throw 'Webview failed to launch' }
  } finally {
    if (-not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
  }
  Start-Sleep -Seconds 3
  $client = [System.Net.Sockets.TcpClient]::new()
  try { $client.Connect('127.0.0.1',15182) } catch [System.Net.Sockets.SocketException] {}
  if ($client.Connected) { throw 'Server survived exit' }
  $client.Dispose()
}
Invoke-KanadeSetup (Join-Path $dest 'uninstall.exe') '/S'
Start-Sleep -Seconds 3
if ((Test-Path $exe) -or (Get-Content $sentinel) -ne 'retain') { throw 'Uninstall check failed' }
New-Item -ItemType Directory release | Out-Null
$name = "Kanade_@VERSION@_x64-setup.exe".Replace('@VERSION@',$v)
Copy-Item $setup "release/$name"
$hash = (Get-FileHash "release/$name" -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -Encoding ascii "release/$name.sha256" "$hash  $name"
