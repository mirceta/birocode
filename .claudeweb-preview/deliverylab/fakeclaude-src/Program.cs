// Lab only (fleet task 221de90e): a pass-through "claude.exe" first on the lab harness's PATH. In the lab AGENT's folder
// (FAKECLAUDE_TARGET_DIR) it can FAIL at once (FAKECLAUDE_FAIL_FLAG exists: an error and exit 1, like a lapsed login) or
// HANG forever (FAKECLAUDE_HANG_FLAG exists). Everywhere else (the arch's own turns) it runs the real CLI unchanged.
using System.Diagnostics;

static string Norm(string? p) => string.IsNullOrEmpty(p) ? "" : Path.GetFullPath(p).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar).ToLowerInvariant();

var target = Norm(Environment.GetEnvironmentVariable("FAKECLAUDE_TARGET_DIR"));
var inAgent = target.Length > 0 && Norm(Environment.CurrentDirectory) == target;
var at = Array.IndexOf(args, "--resume");
var session = at >= 0 && at + 1 < args.Length ? args[at + 1] : "-";
if (inAgent)
{
    var fail = Environment.GetEnvironmentVariable("FAKECLAUDE_FAIL_FLAG");
    if (!string.IsNullOrEmpty(fail) && File.Exists(fail))
    {
        File.AppendAllText(fail + ".log", $"{DateTime.Now:O} failing (pid {Environment.ProcessId}) session {session}\n");
        Console.Error.WriteLine("simulated CLI failure: Invalid API key - Please run /login");
        return 1;
    }
    var hang = Environment.GetEnvironmentVariable("FAKECLAUDE_HANG_FLAG");
    if (!string.IsNullOrEmpty(hang) && File.Exists(hang))
    {
        File.AppendAllText(hang + ".log", $"{DateTime.Now:O} hanging (pid {Environment.ProcessId}) session {session}\n");
        Thread.Sleep(Timeout.Infinite);
    }
}
var real = Environment.GetEnvironmentVariable("FAKECLAUDE_REAL") ?? @"C:\Users\km\.local\bin\claude.exe";
var psi = new ProcessStartInfo(real) { UseShellExecute = false };
foreach (var a in args) psi.ArgumentList.Add(a);
using var p = Process.Start(psi)!;
p.WaitForExit();
return p.ExitCode;
