# Fleet task 7c727af1 (resume a goal in place) - live check on the hub machine WITHOUT deploying: ONE isolated harness
# built from this branch on 127.0.0.1:5310 with a FRESH data dir (no copy of the live arch store: no real goal can be
# touched) and a fresh arch home. Its only goal is a throwaway that drives a temp repo and is told to contact no one.
# Real turns run through the real Claude CLI via a pass-through claude.exe first on PATH (fakeclaude\), which HANGS
# forever while <data>\hang.flag exists - the "turn that never ends" case. Kills only its own PIDs. ASCII only.
$ErrorActionPreference = 'Continue'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$bin = Join-Path $PSScriptRoot 'bin'
$port = 5310
$pw = 'lab-rs-' + (Get-Random -Maximum 99999)
$hub = "http://127.0.0.1:$port"
$stamp = [guid]::NewGuid().ToString('N').Substring(0, 8)
$data = Join-Path $env:TEMP "cw-resumelab-$stamp"
$work = Join-Path $env:TEMP "cw-resumelab-repo-$stamp"
New-Item -ItemType Directory -Force $data, (Join-Path $data 'arch-home'), $work | Out-Null
if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { "ERROR: port $port is already taken"; exit 1 }

Push-Location $repo
& dotnet build ClaudeWeb.App\ClaudeWeb.App.csproj -c Debug -o $bin --nologo -v q 2>&1 | Where-Object { $_ -match ' error ' }
& robocopy "$repo\client\dist" "$bin\client\dist" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
Pop-Location
# A throwaway repo for the goal to "drive" (a goal must name one); nothing is ever sent to it.
Push-Location $work; & git init -q; Set-Content -Path README.md -Value 'resume lab' -Encoding ascii; & git add README.md; & git -c user.email=lab@local -c user.name=lab commit -q -m init; Pop-Location
Set-Content -Path (Join-Path $data 'autopilot-gate.json') -Value '{"enabled":true}' -Encoding ascii

$env:CLAUDEWEB_DATADIR = $data; $env:CLAUDEWEB_PORT = "$port"; $env:CLAUDEWEB_AUTHPASSWORD = $pw; $env:CLAUDEWEB_LANBYPASSCIDRS__0 = ''
$env:CLAUDEWEB_ARCHHOMEDIR = (Join-Path $data 'arch-home'); $env:CLAUDEWEB_PROXY_NO_BROWSER = '1'
$env:PATH = (Join-Path $PSScriptRoot 'fakeclaude') + ';' + $env:PATH
$env:FAKECLAUDE_HANG_FLAG = (Join-Path $data 'hang.flag')
$p = $null
try {
  $p = Start-Process -FilePath "$bin\ClaudeWeb.exe" -WorkingDirectory $bin -PassThru -WindowStyle Minimized
  $up = $false
  for ($i = 0; $i -lt 80 -and -not $up; $i++) {
    Start-Sleep -Milliseconds 500
    $owner = (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess
    $up = ($owner -eq $p.Id)
  }
  if (-not $up) { throw "the isolated harness pid $($p.Id) did not listen on $port" }
  "lab pid $($p.Id) on $port"
  $env:HUB = $hub; $env:HUBPW = $pw; $env:OUT = $PSScriptRoot; $env:LABDATA = $data; $env:LABREPO = $work
  Push-Location "$repo\.preview-test"
  Copy-Item "$PSScriptRoot\resumelab.mjs" "$repo\.preview-test\resumelab-run.mjs" -Force
  & node "$repo\.preview-test\resumelab-run.mjs"
  "node exit $LASTEXITCODE"
  Pop-Location
  "lab sends to repo agents (must be 0): " + ((Select-String -Path (Join-Path $bin 'logs\*.log') -Pattern '[ARCH] sent task' -SimpleMatch -ErrorAction SilentlyContinue | Measure-Object).Count)
  Copy-Item (Get-ChildItem (Join-Path $bin 'logs') -Filter *.log | Sort-Object LastWriteTime | Select-Object -Last 1).FullName (Join-Path $PSScriptRoot 'lab-harness.log') -Force
} catch { "ERROR: $($_.Exception.Message)" }
finally {
  Remove-Item (Join-Path $data 'hang.flag') -ErrorAction SilentlyContinue
  if ($p) { try { & taskkill /PID $p.Id /T /F | Out-Null } catch {} }
  Get-Process claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*resumelab*" } | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
  if ($p) { "isolated pid $($p.Id) still alive: " + [bool](Get-Process -Id $p.Id -ErrorAction SilentlyContinue) }
  try { Remove-Item -Recurse -Force $data, $work -ErrorAction SilentlyContinue } catch {}
  "live :5099 still " + ((Invoke-WebRequest http://127.0.0.1:5099/api/health -UseBasicParsing -TimeoutSec 3).StatusCode)
}
