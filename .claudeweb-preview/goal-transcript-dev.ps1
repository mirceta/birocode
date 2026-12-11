# fleet task 0cfc51de (openspec read-goal-transcript): the dev-instance check. This box has no
# real goal conversation, so an ISOLATED instance of this build (own port, own temp data dir,
# own arch home) is seeded with two goal conversation records — one pinned to a fixture
# transcript (an archived, capped goal), one pinned to a session whose file is gone — and the
# read is exercised through GET /api/arch/goals/{reference}/transcript (the same
# ReadGoalTranscript the arch's read_goal_transcript tool calls). Read-only otherwise; nothing
# outside the checkout, the temp dir and ~/.claude/projects/<temp home> is touched. Writes the
# log + marker (docs/detached-verification-convention.md). ASCII only.
$ErrorActionPreference = 'Continue'
$repo = Split-Path -Parent $PSScriptRoot
$bin = Join-Path $repo '.claudeweb-preview\goaltx\bin'
$log = Join-Path $repo '.claudeweb-preview\goal-transcript-dev.log'
$out = Join-Path $repo '.claudeweb-preview\goal-transcript-dev-result.json'
Start-Transcript -Path $log -Force | Out-Null
$port = 5248; $pw = 'iso-goal-tx-4490'; $base = "http://127.0.0.1:$port"
"build: dotnet build -> $bin"
& dotnet build (Join-Path $repo 'ClaudeWeb.App\ClaudeWeb.App.csproj') --nologo -v q -o $bin | Select-String -Pattern 'error|Build succeeded'
if ($LASTEXITCODE -ne 0) { "BUILD FAILED"; "@@GOALTX@@ exit=1"; Stop-Transcript | Out-Null; exit 1 }
& robocopy (Join-Path $repo 'client\dist') (Join-Path $bin 'client\dist') /MIR /NFL /NDL /NJH /NP | Out-Null
$exe = Join-Path $bin 'ClaudeWeb.exe'
$data = Join-Path $env:TEMP ("cw-goal-tx-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force $data | Out-Null
$home2 = Join-Path $data 'arch-home'
New-Item -ItemType Directory -Force $home2 | Out-Null
$homeFull = [System.IO.Path]::GetFullPath($home2)
$enc = [regex]::Replace($homeFull, '[^A-Za-z0-9]', '-')
$proj = Join-Path $env:USERPROFILE ".claude\projects\$enc"
New-Item -ItemType Directory -Force $proj | Out-Null
$sid1 = [guid]::NewGuid().ToString(); $sid2 = [guid]::NewGuid().ToString()
# The fixture transcript: the goal's loop prompt, mark_step -> marked, send_task -> sent, a reply;
# a second poll with a refused send (busy), a built-in failure, a call without a result, a reply.
$lines = @(
  '{"type":"user","sessionId":"SID","timestamp":"2026-12-09T10:00:00Z","message":{"role":"user","content":"[step plan of goal 64b88053]\n1. o send brief A to spacex/prg\nWork toward this goal until it is genuinely achieved:\nShip the exporter"}}',
  '{"type":"assistant","timestamp":"2026-12-09T10:00:02Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t1","name":"mcp__arch__mark_step","input":{"step":1,"state":"active"}}]}}',
  '{"type":"user","timestamp":"2026-12-09T10:00:03Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t1","content":[{"type":"text","text":"{\"ok\":true,\"status\":\"marked\",\"detail\":\"step 1 is active; 0/1 done\"}"}]}]}}',
  '{"type":"assistant","timestamp":"2026-12-09T10:00:04Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t2","name":"mcp__arch__send_task","input":{"repoId":"spacex/prg","text":"BRIEF A: export the customers to CSV; end with TASK COMMITTED <id> <branch> <commit>"}}]}}',
  '{"type":"user","timestamp":"2026-12-09T10:00:09Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t2","content":"{\"ok\":true,\"status\":\"sent\",\"detail\":\"queued on spacex/prg as arch\"}"}]}}',
  '{"type":"assistant","timestamp":"2026-12-09T10:00:10Z","message":{"role":"assistant","content":[{"type":"text","text":"Brief A sent to spacex/prg; waiting for its closing line."}]}}',
  '{"type":"user","timestamp":"2026-12-09T10:05:00Z","message":{"role":"user","content":[{"type":"text","text":"[step plan of goal 64b88053]\n1. > send brief A to spacex/prg\nWork toward this goal until it is genuinely achieved:\nShip the exporter"}]}}',
  '{"type":"assistant","timestamp":"2026-12-09T10:05:01Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t3","name":"mcp__arch__send_task","input":{"repoId":"spacex/fluent","text":"BRIEF B: import the CSV"}}]}}',
  '{"type":"user","timestamp":"2026-12-09T10:05:02Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t3","content":"{\"ok\":false,\"status\":\"busy\",\"detail\":\"spacex/fluent is mid-turn; busy is not a queue\"}"}]}}',
  '{"type":"assistant","timestamp":"2026-12-09T10:05:03Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t4","name":"Read","input":{"file_path":"C:\\x.txt"}}]}}',
  '{"type":"user","timestamp":"2026-12-09T10:05:04Z","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t4","is_error":true,"content":"Read is not allowed"}]}}',
  '{"type":"assistant","timestamp":"2026-12-09T10:05:05Z","message":{"role":"assistant","content":[{"type":"tool_use","id":"t5","name":"mcp__arch__read_transcript","input":{"repoId":"spacex/prg","tail":2}}]}}',
  '{"type":"assistant","timestamp":"2026-12-09T10:05:06Z","message":{"role":"assistant","content":[{"type":"text","text":"fluent is busy; prg has not answered yet. Nothing else changed."}]}}'
)
[System.IO.File]::WriteAllLines((Join-Path $proj "$sid1.jsonl"), ($lines | ForEach-Object { $_.Replace('SID', $sid1) }))
$arch = @{
  ManagedRepoIds = @(); ManagedFleet = @(); AcceptFleetSends = $false; Watermark = -1; Conversations = @(
    @{ Id = '@arch'; Name = 'Arch agent'; Watermark = -1; CreatedAt = 0 },
    @{ Id = '@arch:f280182c'; Name = 'goal: Ship the exporter'; SessionId = $sid1; Watermark = -1; CreatedAt = 1796812000000; GoalId = '64b88053'; GoalText = 'Ship the exporter'; GoalRepos = @('r-prg'); GoalTasks = @(); GoalState = 'capped'; GoalStartedAt = 1796812000000; GoalEndedAt = 1796815600000; GoalStartedBy = 'operator'; GoalOutcome = 'cap: cap 12/12 reached'; GoalQueue = @(); GoalPlan = @(@{ Title = 'send brief A to spacex/prg'; Done = 'its closing line'; Kind = 'send'; State = 'active'; Counter = 0; UpdatedAt = 1796812002000; AwaitsHuman = $false }); GoalPlanDerived = $false; GoalArchived = $true; GoalArchivedAt = 1796819200000 },
    @{ Id = '@arch:7801b11f'; Name = 'goal: Ship the exporter (continued)'; SessionId = $sid2; Watermark = -1; CreatedAt = 1796820000000; GoalId = 'eb821d31'; GoalText = 'Ship the exporter'; GoalRepos = @('r-prg'); GoalTasks = @(); GoalState = 'stopped'; GoalStartedAt = 1796820000000; GoalEndedAt = 1796823600000; GoalStartedBy = 'operator'; GoalOutcome = 'stopped by operator'; GoalQueue = @(); GoalPlan = @(); GoalPlanDerived = $false; GoalContinues = '64b88053'; GoalArchived = $false },
    @{ Id = '@arch:aaaa0003'; Name = 'goal: never ran'; Watermark = -1; CreatedAt = 1796830000000; GoalId = 'c0ffee11'; GoalText = 'never ran'; GoalRepos = @('r-prg'); GoalTasks = @(); GoalState = 'stopped'; GoalStartedAt = 1796830000000; GoalEndedAt = 1796830001000; GoalStartedBy = 'operator'; GoalQueue = @(); GoalPlan = @(); GoalArchived = $false }
  )
}
[System.IO.File]::WriteAllText((Join-Path $data 'arch.json'), ($arch | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding $false))
Set-Content -Path (Join-Path $data 'autopilot-gate.json') -Value '{"enabled":false}' -Encoding ascii
$env:CLAUDEWEB_DATADIR = $data; $env:CLAUDEWEB_PORT = "$port"; $env:CLAUDEWEB_AUTHPASSWORD = $pw; $env:CLAUDEWEB_LANBYPASSCIDRS__0 = ''; $env:CLAUDEWEB_ARCHHOMEDIR = $homeFull
$p = Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
$ok = $false
for ($i = 0; $i -lt 60; $i++) { Start-Sleep -Milliseconds 500; try { $null = Invoke-WebRequest "$base/api/health" -UseBasicParsing -TimeoutSec 2; $ok = $true; break } catch {} }
"booted pid $($p.Id) health=$ok data=$data home=$homeFull projects=$proj"
$code = 1
try {
  if (-not $ok) { throw 'the isolated harness did not boot' }
  $H = @{ 'X-Auth-Password' = $pw }
  function Get-Json($url) {
    try { $r = Invoke-WebRequest -UseBasicParsing -Uri $url -Headers $H -TimeoutSec 20; return @{ status = [int]$r.StatusCode; body = ($r.Content | ConvertFrom-Json) } }
    catch {
      $resp = $_.Exception.Response; $sc = 0; if ($resp) { $sc = [int]$resp.StatusCode }
      $txt = ''; try { $sr = New-Object System.IO.StreamReader($resp.GetResponseStream()); $txt = $sr.ReadToEnd() } catch {}
      $parsed = $null; if ($txt) { try { $parsed = $txt | ConvertFrom-Json } catch { $parsed = $txt } }
      return @{ status = $sc; body = $parsed }
    }
  }
  $r = @{}
  $r.tools = (Get-Json "$base/api/arch/tools").body.tools | Where-Object { $_.name -in @('read_goal_transcript', 'read_transcript') } | ForEach-Object { @{ name = $_.name; params = ($_.inputSchema.properties.PSObject.Properties.Name -join ',') } }
  $r.convs = (Get-Json "$base/api/arch/conversations").body.conversations | ForEach-Object { "$($_.id) goal=$($_.goal.id) state=$($_.goal.state) archived=$($_.goal.archived)" }
  $r.byGoalTail8 = Get-Json "$base/api/arch/goals/64b88053/transcript?tail=8"
  $eb = $r.byGoalTail8.body.data.earlierBefore
  $r.byConvEarlier = Get-Json "$base/api/arch/goals/@arch:f280182c/transcript?tail=8&before=$eb"
  $r.byPrefix = Get-Json "$base/api/arch/goals/64b8/transcript?tail=3"
  $r.missingFile = Get-Json "$base/api/arch/goals/eb821d31/transcript"
  $r.noSession = Get-Json "$base/api/arch/goals/c0ffee11/transcript"
  $r.unknown = Get-Json "$base/api/arch/goals/nope9999/transcript"
  $r.operatorChat = Get-Json "$base/api/arch/goals/@arch/transcript"
  $checks = [ordered]@{
    toolInCatalogue = (($r.tools | Where-Object { $_.name -eq 'read_goal_transcript' }).params -split ',') -contains 'before'
    archivedGoalReadsByGoalId = $r.byGoalTail8.status -eq 200 -and $r.byGoalTail8.body.status -eq 'ok' -and $r.byGoalTail8.body.data.header.archived -eq $true -and $r.byGoalTail8.body.data.header.bucket -eq 'archived' -and $r.byGoalTail8.body.data.total -eq 14 -and $r.byGoalTail8.body.data.items.Count -eq 8
    statusesPresent = ($r.byGoalTail8.body.data.items | Where-Object { $_.kind -eq 'tool_result' } | ForEach-Object { $_.status }) -contains 'busy'
    earlierPageByConversationId = $r.byConvEarlier.status -eq 200 -and $r.byConvEarlier.body.data.to -eq ($eb - 1) -and (($r.byConvEarlier.body.data.items | Where-Object { $_.kind -eq 'tool_result' } | ForEach-Object { $_.status }) -contains 'sent')
    prefixResolves = $r.byPrefix.status -eq 200 -and $r.byPrefix.body.data.header.goalId -eq '64b88053'
    missingFileIsNotFound = $r.missingFile.status -eq 404 -and $r.missingFile.body.status -eq 'not-found' -and ($r.missingFile.body.detail -match 'no transcript file') -and ($r.missingFile.body.detail -match 'arch/goals/eb821d31/transcript.jsonl')
    neverRanIsNoSession = $r.noSession.status -eq 400 -and $r.noSession.body.status -eq 'no-session'
    unknownIsNotFound = $r.unknown.status -eq 404 -and ($r.unknown.body.detail -match 'no goal or arch conversation')
    operatorChatAnswers = $r.operatorChat.body.status -in @('no-session', 'ok', 'empty')
  }
  $r.checks = $checks
  $allOk = ($checks.Values | Where-Object { -not $_ } | Measure-Object).Count -eq 0
  [System.IO.File]::WriteAllText($out, ($r | ConvertTo-Json -Depth 12), (New-Object System.Text.UTF8Encoding $false))
  "---- checks ----"; $checks.GetEnumerator() | ForEach-Object { "$(if ($_.Value) { 'ok ' } else { 'BAD' }) $($_.Key)" }
  "---- example: GET /api/arch/goals/64b88053/transcript?tail=8 ----"
  ($r.byGoalTail8.body | ConvertTo-Json -Depth 10)
  "---- missing file ----"
  ($r.missingFile.body | ConvertTo-Json -Depth 6)
  $code = if ($allOk) { 0 } else { 1 }
} catch {
  "ERROR: $($_.Exception.Message)"
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
  try { Remove-Item -Recurse -Force $proj -ErrorAction SilentlyContinue } catch {}
  "harness stopped; exit $code; data dir $data kept, fixture projects dir removed"
  "@@GOALTX@@ exit=$code"
  Stop-Transcript | Out-Null
}
exit $code
