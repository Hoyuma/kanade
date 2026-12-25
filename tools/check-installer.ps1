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
# Exit code 0 is not proof: a silent setup skips a file it cannot replace.
function Assert-KanadeFiles {
  $list = Get-Content -Raw (Join-Path $dest 'runtime/files.json') | ConvertFrom-Json -AsHashtable
  if ($list.Count -lt 100) { throw 'File list missing' }
  foreach ($name in $list.Keys) {
    if ((Get-FileHash (Join-Path "$dest/runtime" $name) -Algorithm SHA256).Hash -ne $list[$name]) { throw "Not replaced: $name" }
  }
}
function Wait-KanadeListener {
  foreach ($i in 1..60) {
    Start-Sleep -Milliseconds 500
    try { if ((Invoke-WebRequest 'http://127.0.0.1:15182/' -TimeoutSec 2).Content -match 'main.mjs') { return } } catch {}
  }
  throw 'No listener'
}
foreach ($pass in 1,2) {
  Invoke-KanadeSetup $setup "/S /D=$dest"
  Assert-KanadeFiles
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
# The one-press update, with everything a user may have open: 奏 itself and the
# MCP servers that AI apps run with the bundled node.exe.
$asides = { @(Get-ChildItem (Join-Path $dest 'runtime') -Filter '*.kanade-old').Count }
foreach ($name in 'node.exe','kanade-core.exe') {
  # Still runs, but is not the packaged file any more. The update has to replace it.
  $file = [System.IO.File]::Open((Join-Path $dest "runtime/$name"), 'Append')
  $file.WriteByte(0); $file.Dispose()
}
$servers = @(foreach ($name in 'mcp.mjs','compose-mcp.mjs') {
  $info = [System.Diagnostics.ProcessStartInfo]::new((Join-Path $dest 'runtime/node.exe'))
  $info.ArgumentList.Add((Join-Path $dest "runtime/tools/$name"))
  $info.RedirectStandardInput = $true; $info.UseShellExecute = $false
  [System.Diagnostics.Process]::Start($info)
})
$process = Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru
Wait-KanadeListener
$updates = Join-Path $root 'update'
New-Item -ItemType Directory (Join-Path $updates 'run') | Out-Null
$file = Join-Path $updates "Kanade_$($v)_x64-setup.exe"
Copy-Item $setup $file
Copy-Item (Join-Path $dest 'runtime/node.exe') (Join-Path $updates 'run/node.exe')
Copy-Item (Join-Path $dest 'runtime/tools/update-install.mjs') (Join-Path $updates 'run')
$sum = (Get-FileHash $file -Algorithm SHA256).Hash.ToLowerInvariant()
# 奏 is left open: the setup has to end it, as when a user starts the setup by hand.
$helper = Start-Process (Join-Path $updates 'run/node.exe') -PassThru -WindowStyle Hidden -ArgumentList @(
  "`"$updates/run/update-install.mjs`"", "`"$dest`"", $v, $v, $sum)
if (-not $helper.WaitForExit(240000)) { throw 'Update did not finish. A dialog may be waiting.' }
$result = Get-Content -Raw (Join-Path $updates 'result.json') | ConvertFrom-Json
if (-not $result.ok) { throw "Update failed: $($result.reason)" }
Assert-KanadeFiles
if (-not $process.HasExited) { throw 'The old window survived the update' }
if ($servers | Where-Object HasExited) { throw 'The update ended an MCP server' }
if ((& $asides) -lt 1) { throw 'Expected the node.exe in use to be set aside' }
Wait-KanadeListener
Get-Process kanade-desktop | Stop-Process -Force
$servers | ForEach-Object { $_.Kill(); $_.WaitForExit() }
Start-Sleep -Seconds 3
Invoke-KanadeSetup $setup "/S /D=$dest"
Assert-KanadeFiles
if (& $asides) { throw 'Files set aside were not removed' }
Invoke-KanadeSetup (Join-Path $dest 'uninstall.exe') '/S'
Start-Sleep -Seconds 3
if ((Test-Path $exe) -or (Get-Content $sentinel) -ne 'retain') { throw 'Uninstall check failed' }
New-Item -ItemType Directory release | Out-Null
$name = "Kanade_@VERSION@_x64-setup.exe".Replace('@VERSION@',$v)
Copy-Item $setup "release/$name"
$hash = (Get-FileHash "release/$name" -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -Encoding ascii "release/$name.sha256" "$hash  $name"
