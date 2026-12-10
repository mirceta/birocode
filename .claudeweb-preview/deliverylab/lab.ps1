# Fleet task 221de90e (honest delivery) - live check on the hub machine WITHOUT deploying, on throwaway agents only:
# ONE isolated harness built from this branch on 127.0.0.1:5311, FRESH data dir and arch home (no copy of the live
# stores: web-flow-autodev#2 and every real agent are untouched), a throwaway git repo "lab-agent" with three real
# conversations made by the real Claude CLI before the start (S1, S2, S3). A pass-through claude.exe first on PATH can
# FAIL or HANG the lab agent's runs only (flag files). A throwaway goal's real turns call send_task / read_transcript
# on lab-agent while the script turns the cases on. Kills only its own PIDs. ASCII only.
$ErrorActionPreference = 'Continue'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$bin = Join-Path $PSScriptRoot 'bin'
$port = 5311
$pw = 'lab-dl-' + (Get-Random -Maximum 99999)
$hub = "http://127.0.0.1:$port"
$stamp = [guid]::NewGuid().ToString('N').Substring(0, 8)
$data = Join-Path $env:TEMP "cw-deliverylab-$stamp"
$work = Join-Path $env:TEMP "cw-deliverylab-agent-$stamp"
New-Item -ItemType Directory -Force $data, (Join-Path $data 'arch-home'), $work | Out-Null
if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { "ERROR: port $port is already taken"; exit 1 }

Push-Location $repo
& dotnet build ClaudeWeb.App\ClaudeWeb.App.csproj -c Debug -o $bin --nologo -v q 2>&1 | Where-Object { $_ -match ' error ' }
& robocopy "$repo\client\dist" "$bin\client\dist" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
Pop-Location
Push-Location $work; & git init -q; Set-Content -Path README.md -Value 'delivery lab agent' -Encoding ascii; & git add README.md; & git -c user.email=lab@local -c user.name=lab commit -q -m init; Pop-Location

# Three real conversations of the lab agent, made by the real CLI in its folder.
$sessions = @()
foreach ($i in 1..3) {
  Push-Location $work
  $j = & 'C:\Users\km\.local\bin\claude.exe' -p "Reply with the single word OK$i." --output-format json 2>$null | Out-String
  Pop-Location
  $sid = ($j | ConvertFrom-Json).session_id
  "lab conversation S$i = $sid"
  $sessions += $sid
}
Set-Content -Path (Join-Path $data 'autopilot-gate.json') -Value '{"enabled":true}' -Encoding ascii

$env:CLAUDEWEB_DATADIR = $data; $env:CLAUDEWEB_PORT = "$port"; $env:CLAUDEWEB_AUTHPASSWORD = $pw; $env:CLAUDEWEB_LANBYPASSCIDRS__0 = ''
$env:CLAUDEWEB_ARCHHOMEDIR = (Join-Path $data 'arch-home'); $env:CLAUDEWEB_PROXY_NO_BROWSER = '1'
$env:PATH = (Join-Path $PSScriptRoot 'fakeclaude') + ';' + $env:PATH
$env:FAKECLAUDE_TARGET_DIR = $work
$env:FAKECLAUDE_FAIL_FLAG = (Join-Path $data 'fail.flag')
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
  $env:S1 = $sessions[0]; $env:S2 = $sessions[1]; $env:S3 = $sessions[2]
  Push-Location "$repo\.preview-test"
  Copy-Item "$PSScriptRoot\deliverylab.mjs" "$repo\.preview-test\deliverylab-run.mjs" -Force
  & node "$repo\.preview-test\deliverylab-run.mjs"
  "node exit $LASTEXITCODE"
  Pop-Location
  Copy-Item (Get-ChildItem (Join-Path $bin 'logs') -Filter *.log | Sort-Object LastWriteTime | Select-Object -Last 1).FullName (Join-Path $PSScriptRoot 'lab-harness.log') -Force
} catch { "ERROR: $($_.Exception.Message)" }
finally {
  Remove-Item (Join-Path $data '*.flag') -ErrorAction SilentlyContinue
  if ($p) { try { & taskkill /PID $p.Id /T /F | Out-Null } catch {} }
  Get-Process claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*deliverylab*" } | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
  if ($p) { "isolated pid $($p.Id) still alive: " + [bool](Get-Process -Id $p.Id -ErrorAction SilentlyContinue) }
  try { Remove-Item -Recurse -Force $data, $work -ErrorAction SilentlyContinue } catch {}
  "live :5099 still " + ((Invoke-WebRequest http://127.0.0.1:5099/api/health -UseBasicParsing -TimeoutSec 3).StatusCode)
}
