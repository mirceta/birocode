# Runs once, by itself, after the PC has restarted and signed itself in: waits until the harness and the desk mirror
# answer and the desktop is unlocked, then asks the glasses app on the phone to show the PC's desktop and takes a
# picture of what the glasses show. Everything goes to a log whose last line is the verdict (@@DESK@@ ...).
$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$out  = Join-Path (Split-Path -Parent $here) '.preview-test\desk-after-restart'
New-Item -ItemType Directory -Force $out | Out-Null
$log  = Join-Path $out 'run.log'
function Say($s) { ("{0}  {1}" -f (Get-Date -Format 'HH:mm:ss'), $s) | Out-File -FilePath $log -Append -Encoding utf8 }
function Code($u) { try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 $u).StatusCode } catch { 0 } }
Say 'started after the restart'

$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
$phone = '100.81.240.63:5555'
$glasses = '4626964009369245189'

# the mirror may not have been started by the sign-in yet
if ((Code 'http://localhost:5340/health') -ne 200) { Start-Process wscript.exe -ArgumentList '//nologo', ('"' + (Join-Path $here 'start.vbs') + '"') }

$ok = $false
for ($i = 0; $i -lt 90; $i++) {
    $h = Code 'http://localhost:5099/api/health'
    $locked = $null
    try { $locked = (Invoke-RestMethod -TimeoutSec 5 'http://localhost:5340/info').locked } catch { }
    if ($h -eq 200 -and $locked -eq $false) { $ok = $true; break }
    if ($i % 6 -eq 0) { Say ("waiting: harness {0}, mirror locked={1}" -f $h, $locked) }
    Start-Sleep 5
}
if (-not $ok) { Say '@@DESK@@ FAIL: the harness or an unlocked desktop did not come up within 7 minutes'; exit 1 }
Say 'the harness answers and the desktop is unlocked'

& $adb connect $phone | Out-Null
Start-Sleep 2
$r = & $adb -s $phone shell 'am start -n desk.glasses/.MainActivity --es do pc' 2>&1
Say ("asked the phone app to show the PC: " + ($r -join ' '))
Start-Sleep 25
$png = Join-Path $out 'glasses.png'
cmd /c ('"' + $adb + '" -s ' + $phone + ' exec-out "screencap -p -d ' + $glasses + '" > "' + $png + '"')
$size = 0; if (Test-Path $png) { $size = (Get-Item $png).Length }
$applog = (& $adb -s $phone shell 'logcat -d -s GlassesDesk' 2>&1 | Select-String 'desktop:' | Select-Object -Last 1)
Say ("the app said: " + $applog)
Say ("@@DESK@@ DONE: picture of the glasses saved ({0} bytes) at {1}" -f $size, $png)
