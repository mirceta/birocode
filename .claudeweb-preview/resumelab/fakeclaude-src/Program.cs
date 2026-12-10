// Lab only (fleet task 7c727af1): a pass-through "claude.exe" placed first on the lab harness's PATH. It runs the REAL
// Claude CLI with the same arguments and stdio — unless the file named by FAKECLAUDE_HANG_FLAG exists, in which case it
// hangs forever without output: the "turn that never ends" (a lapsed CLI login) the cancel-stuck-turn path must handle.
using System.Diagnostics;

var flag = Environment.GetEnvironmentVariable("FAKECLAUDE_HANG_FLAG");
if (!string.IsNullOrEmpty(flag) && File.Exists(flag))
{
    var at = Array.IndexOf(args, "--resume");
    var session = at >= 0 && at + 1 < args.Length ? args[at + 1] : "-";
    File.AppendAllText(flag + ".log", $"{DateTime.Now:O} hanging (pid {Environment.ProcessId}) session {session}\n");
    Thread.Sleep(Timeout.Infinite);
}
var real = Environment.GetEnvironmentVariable("FAKECLAUDE_REAL") ?? @"C:\Users\km\.local\bin\claude.exe";
var psi = new ProcessStartInfo(real) { UseShellExecute = false };
foreach (var a in args) psi.ArgumentList.Add(a);
using var p = Process.Start(psi)!;
p.WaitForExit();
return p.ExitCode;
