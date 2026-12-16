# openspec arch-viz-paged-read-patch (fleet task d01668dc) - live check WITHOUT deploying: ONE isolated harness
# built from this branch on 127.0.0.1:5314 with a FRESH data dir and a fresh arch home. The store is seeded with
# ONE page: the real 40 KB "Bironext local effort" page the arch could not read (taken from the dated backup of
# the live store, read-only). Then a REAL arch turn reads it in parts and patches one node (vizreadlab.mjs).
# Kills only its own PID. ASCII only.
$ErrorActionPreference = 'Continue'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$bin = Join-Path $PSScriptRoot 'bin'
$port = 5314
$pw = 'lab-vr-' + (Get-Random -Maximum 99999)
$hub = "http://127.0.0.1:$port"
$stamp = [guid]::NewGuid().ToString('N').Substring(0, 8)
$data = Join-Path $env:TEMP "cw-vizreadlab-$stamp"
New-Item -ItemType Directory -Force $data, (Join-Path $data 'arch-home') | Out-Null
if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { "ERROR: port $port is already taken"; exit 1 }

Push-Location $repo
& dotnet build ClaudeWeb.App\ClaudeWeb.App.csproj -c Debug -o $bin --nologo -v q 2>&1 | Where-Object { $_ -match ' error ' }
& robocopy "$repo\client\dist" "$bin\client\dist" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
Pop-Location

# The gate is OPEN in the lab: an Operator send to the arch needs it; no loops are copied, so nothing else can run.
Set-Content -Path (Join-Path $data 'autopilot-gate.json') -Value '{"enabled":true}' -Encoding ascii
$env:CLAUDEWEB_DATADIR = $data; $env:CLAUDEWEB_PORT = "$port"; $env:CLAUDEWEB_AUTHPASSWORD = $pw; $env:CLAUDEWEB_LANBYPASSCIDRS__0 = ''
$env:CLAUDEWEB_ARCHHOMEDIR = (Join-Path $data 'arch-home'); $env:CLAUDEWEB_PROXY_NO_BROWSER = '1'
$env:HUB = $hub; $env:HUBPW = $pw; $env:OUT = $PSScriptRoot; $env:LABDATA = $data
$env:LIVEBACKUP = (Join-Path $env:APPDATA 'ClaudeWeb\visualizations.backup-2026-12-16-153718.json')

$p = $null
try {
  $env:PHASE = 'seed'; & node "$PSScriptRoot\vizreadlab.mjs"; "seed exit $LASTEXITCODE"
  $p = Start-Process -FilePath "$bin\ClaudeWeb.exe" -WorkingDirectory $bin -PassThru -WindowStyle Minimized
  $up = $false
  for ($i = 0; $i -lt 80 -and -not $up; $i++) {
    Start-Sleep -Milliseconds 500
    $owner = (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess
    $up = ($owner -eq $p.Id)
  }
  if (-not $up) { throw "the isolated harness pid $($p.Id) did not listen on $port" }
  "lab pid $($p.Id) on $port"
  $env:PHASE = 'check'; & node "$PSScriptRoot\vizreadlab.mjs"; "check exit $LASTEXITCODE"
} catch { "ERROR: $($_.Exception.Message)" }
finally {
  if ($p) { try { & taskkill /PID $p.Id /T /F 2>$null | Out-Null } catch {} }
  for ($i = 0; $i -lt 20; $i++) { if (-not (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Milliseconds 300 }
  Start-Sleep -Milliseconds 500
  try { Remove-Item -Recurse -Force $data -ErrorAction SilentlyContinue } catch {}
  "lab port still listening: " + [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
  "live :5099 still " + ((Invoke-WebRequest http://127.0.0.1:5099/api/health -UseBasicParsing -TimeoutSec 3).StatusCode)
  "@@VIZREADLAB_DONE@@"
}
