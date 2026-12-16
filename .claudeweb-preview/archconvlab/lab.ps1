# openspec arch-tab-conversation-list - live check WITHOUT deploying: ONE isolated harness built from this
# branch on 127.0.0.1:5312 with a FRESH data dir and a fresh arch home. No turn is ever run (no CLI call):
# phase 1 creates conversations over the API; the store is then edited on disk (two conversations backdated,
# one given a finished goal) and the harness restarted for the browser check. Kills only its own PIDs. ASCII only.
$ErrorActionPreference = 'Continue'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$bin = Join-Path $PSScriptRoot 'bin'
$port = 5312
$pw = 'lab-ac-' + (Get-Random -Maximum 99999)
$hub = "http://127.0.0.1:$port"
$stamp = [guid]::NewGuid().ToString('N').Substring(0, 8)
$data = Join-Path $env:TEMP "cw-archconvlab-$stamp"
New-Item -ItemType Directory -Force $data, (Join-Path $data 'arch-home') | Out-Null
if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { "ERROR: port $port is already taken"; exit 1 }

Push-Location $repo
& dotnet build ClaudeWeb.App\ClaudeWeb.App.csproj -c Debug -o $bin --nologo -v q 2>&1 | Where-Object { $_ -match ' error ' }
& robocopy "$repo\client\dist" "$bin\client\dist" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
Pop-Location

$env:CLAUDEWEB_DATADIR = $data; $env:CLAUDEWEB_PORT = "$port"; $env:CLAUDEWEB_AUTHPASSWORD = $pw; $env:CLAUDEWEB_LANBYPASSCIDRS__0 = ''
$env:CLAUDEWEB_ARCHHOMEDIR = (Join-Path $data 'arch-home'); $env:CLAUDEWEB_PROXY_NO_BROWSER = '1'
$env:HUB = $hub; $env:HUBPW = $pw; $env:OUT = $PSScriptRoot; $env:LABDATA = $data

function Start-Lab {
  $p = Start-Process -FilePath "$bin\ClaudeWeb.exe" -WorkingDirectory $bin -PassThru -WindowStyle Minimized
  $up = $false
  for ($i = 0; $i -lt 80 -and -not $up; $i++) {
    Start-Sleep -Milliseconds 500
    $owner = (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess
    $up = ($owner -eq $p.Id)
  }
  if (-not $up) { throw "the isolated harness pid $($p.Id) did not listen on $port" }
  "lab pid $($p.Id) on $port"
  return $p
}
function Stop-Lab($p) {
  if ($p) { try { & taskkill /PID $p.Id /T /F | Out-Null } catch {} }
  for ($i = 0; $i -lt 20; $i++) { if (-not (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Milliseconds 300 }
}

$p = $null
try {
  Copy-Item "$PSScriptRoot\archconvlab.mjs" "$repo\.preview-test\archconvlab-run.mjs" -Force
  $out = Start-Lab; $p = $out | Select-Object -Last 1; $out | Select-Object -First 1
  Push-Location "$repo\.preview-test"; $env:PHASE = 'seed'; & node "$repo\.preview-test\archconvlab-run.mjs"; "seed exit $LASTEXITCODE"; Pop-Location
  Stop-Lab $p; $p = $null
  Push-Location "$repo\.preview-test"; $env:PHASE = 'edit'; & node "$repo\.preview-test\archconvlab-run.mjs"; "edit exit $LASTEXITCODE"; Pop-Location
  $out = Start-Lab; $p = $out | Select-Object -Last 1; $out | Select-Object -First 1
  Push-Location "$repo\.preview-test"; $env:PHASE = 'check'; & node "$repo\.preview-test\archconvlab-run.mjs"; "check exit $LASTEXITCODE"; Pop-Location
} catch { "ERROR: $($_.Exception.Message)" }
finally {
  Stop-Lab $p
  Start-Sleep -Milliseconds 500
  try { Remove-Item -Recurse -Force $data -ErrorAction SilentlyContinue } catch {}
  Remove-Item "$repo\.preview-test\archconvlab-run.mjs" -ErrorAction SilentlyContinue
  "live :5099 still " + ((Invoke-WebRequest http://127.0.0.1:5099/api/health -UseBasicParsing -TimeoutSec 3).StatusCode)
}
