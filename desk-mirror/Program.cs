// Desk mirror: this PC's own desktop as a web page, for the screen in the glasses.
//
// A small service in the Operator's desktop session: it hands out the screen as JPEG frames and takes mouse and keyboard
// events back. It listens on loopback only; the harness serves it on its Local tab path (/api/localview/<repo>/app/<id>/),
// so the harness sign-in is its gate and Tailscale its road. No Windows password, no extra app on the phone.
//
//   GET  ./            the page (wwwroot/index.html)
//   GET  ./info        { monitors: [{ i, w, h, primary }], locked }
//   GET  ./frame?m=0&w=1600&q=45&since=<etag>   a JPEG of monitor m, or 204 when the picture has not changed
//   POST ./input       { t: "m"|"d"|"u"|"w"|"k"|"text", ... }   see Input.Apply
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows.Forms;

namespace DeskMirror;

public static class Program
{
    public const int Port = 5340;
    static int Leave, Inputs, View = -1;

    public static void Main(string[] args)
    {
        Native.SetProcessDpiAwarenessContext(new IntPtr(-4));   // per-monitor v2: real pixels, not the scaled ones
        var b = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory, WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot") });
        b.Logging.ClearProviders();
        var app = b.Build();
        app.Urls.Add($"http://localhost:{Port}");               // both loopbacks; never the network
        app.UseDefaultFiles();
        app.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = c => c.Context.Response.Headers.CacheControl = "no-store" });

        app.MapGet("/health", () => Results.Text("ok"));
        app.MapGet("/info", () => Results.Json(new
        {
            monitors = Screen.AllScreens.Select((s, i) => new { i, w = s.Bounds.Width, h = s.Bounds.Height, primary = s.Primary }),
            locked = Native.InputDesktop() != "Default", desktop = Native.InputDesktop(), error = Capture.Error,
            saverLocks = Native.SaverLocks(), leave = Leave, inputs = Inputs, view = View,
        }));
        // "Back to the harness": the page in the glasses sees the number change on its next frame and goes back by itself.
        // Which of the PC's screens the page in the glasses shows: set from the phone, followed by the page.
        app.MapPost("/view", (int m) => { View = Math.Clamp(m, 0, Screen.AllScreens.Length - 1); return Results.Json(new { view = View }); });
        app.MapPost("/leave", () => Results.Json(new { leave = Interlocked.Increment(ref Leave) }));
        // The screen saver with "on resume, show the sign-in screen" locks the PC after ten idle minutes, and a locked PC shows no desktop.
        app.MapPost("/nolock", () => { Native.NoSaver(); return Results.Json(new { saverLocks = Native.SaverLocks() }); });
        app.MapGet("/frame", (HttpContext c, int? m, int? w, int? q, string? since) =>
        {
            var f = Capture.Frame(m ?? 0, Math.Clamp(w ?? 1600, 320, 3840), Math.Clamp(q ?? 45, 10, 90));
            c.Response.Headers.CacheControl = "no-store";
            c.Response.Headers["X-Frame"] = f.Tag;
            c.Response.Headers["X-Leave"] = Leave.ToString();
            c.Response.Headers["X-View"] = View.ToString();
            c.Response.Headers["X-Size"] = $"{f.SrcW}x{f.SrcH}";
            if (since == f.Tag) return Results.StatusCode(204);
            return Results.Bytes(f.Jpeg, "image/jpeg");
        });
        app.MapPost("/input", async (HttpContext c) =>
        {
            using var doc = await JsonDocument.ParseAsync(c.Request.Body);
            // one event, or a list of them in order (the phone sends what gathered while the last request was on its way)
            if (doc.RootElement.ValueKind == JsonValueKind.Array) foreach (var e in doc.RootElement.EnumerateArray()) Input.Apply(e); else Input.Apply(doc.RootElement);
            Interlocked.Increment(ref Inputs);
            return Results.Ok(new { ok = true });
        });
        app.Run();
    }
}

public sealed record Shot(byte[] Jpeg, string Tag, int SrcW, int SrcH);

public static class Capture
{
    static readonly object Gate = new();
    static readonly ImageCodecInfo Jpeg = ImageCodecInfo.GetImageEncoders().First(e => e.FormatID == ImageFormat.Jpeg.Guid);
    public static bool Locked { get; private set; }
    public static string Error { get; private set; } = "";

    public static Shot Frame(int monitor, int width, int quality)
    {
        lock (Gate)
        {
            var screens = Screen.AllScreens;
            var s = screens[Math.Clamp(monitor, 0, screens.Length - 1)];
            var r = s.Bounds;
            int outW = Math.Min(width, r.Width), outH = (int)Math.Round(r.Height * (outW / (double)r.Width));
            using var full = new Bitmap(r.Width, r.Height, PixelFormat.Format24bppRgb);
            try
            {
                using var g = Graphics.FromImage(full);
                g.CopyFromScreen(r.Location, Point.Empty, r.Size, CopyPixelOperation.SourceCopy);
                DrawCursor(g, r);
                Locked = false;
            }
            catch (Exception ex)
            {
                // the desktop cannot be read while the PC shows its lock screen
                Locked = true; Error = ex.GetType().Name + ": " + ex.Message;
                using var g = Graphics.FromImage(full);
                g.Clear(Color.FromArgb(20, 24, 32));
                using var f = new Font("Segoe UI", Math.Max(18, r.Height / 28f), FontStyle.Bold);
                g.DrawString("The PC's screen is locked: its desktop cannot be shown.", f, Brushes.White, 60, 60);
            }
            using var small = new Bitmap(outW, outH, PixelFormat.Format24bppRgb);
            using (var g2 = Graphics.FromImage(small))
            {
                g2.InterpolationMode = outW == r.Width ? InterpolationMode.NearestNeighbor : InterpolationMode.Bilinear;
                g2.DrawImage(full, 0, 0, outW, outH);
            }
            string tag = Hash(small);
            using var ms = new MemoryStream();
            using var ep = new EncoderParameters(1);
            ep.Param[0] = new EncoderParameter(Encoder.Quality, (long)quality);
            small.Save(ms, Jpeg, ep);
            return new Shot(ms.ToArray(), tag, r.Width, r.Height);
        }
    }

    /// <summary>A cheap fingerprint of the picture, so an unchanged screen costs the network nothing.</summary>
    static unsafe string Hash(Bitmap bmp)
    {
        var d = bmp.LockBits(new Rectangle(0, 0, bmp.Width, bmp.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        try
        {
            ulong h = 1469598103934665603UL; byte* p = (byte*)d.Scan0; long n = (long)d.Stride * d.Height;
            for (long i = 0; i < n; i += 7) { h ^= p[i]; h *= 1099511628211UL; }
            return h.ToString("x");
        }
        finally { bmp.UnlockBits(d); }
    }

    static void DrawCursor(Graphics g, Rectangle r)
    {
        var ci = new Native.CURSORINFO { cbSize = Marshal.SizeOf<Native.CURSORINFO>() };
        if (!Native.GetCursorInfo(ref ci) || ci.flags != 1 || ci.hCursor == IntPtr.Zero) return;
        var hdc = g.GetHdc();
        try { Native.DrawIconEx(hdc, ci.ptScreenPos.X - r.X, ci.ptScreenPos.Y - r.Y, ci.hCursor, 0, 0, 0, IntPtr.Zero, 3); }
        finally { g.ReleaseHdc(hdc); }
    }
}

public static class Input
{
    /// <summary>
    /// m: move to x,y (0..1 of monitor mon)   d / u: button down / up (b: 0 left, 1 middle, 2 right) at x,y
    /// w: wheel, d notches (+ = up)            k: key, vk (Windows virtual key), down true/false
    /// text: s typed as it is (any language)
    /// </summary>
    public static void Apply(JsonElement e)
    {
        string t = e.GetProperty("t").GetString() ?? "";
        if (e.TryGetProperty("x", out var xe) && e.TryGetProperty("y", out var ye))
        {
            var screens = Screen.AllScreens;
            var s = screens[Math.Clamp(e.TryGetProperty("mon", out var me) ? me.GetInt32() : 0, 0, screens.Length - 1)].Bounds;
            Native.SetCursorPos(s.X + (int)Math.Round(Math.Clamp(xe.GetDouble(), 0, 1) * (s.Width - 1)), s.Y + (int)Math.Round(Math.Clamp(ye.GetDouble(), 0, 1) * (s.Height - 1)));
        }
        switch (t)
        {
            case "r":   // a trackpad's move: by dx, dy pixels from where the pointer is
                Native.MouseMove((int)Math.Round(e.GetProperty("dx").GetDouble()), (int)Math.Round(e.GetProperty("dy").GetDouble()));
                break;
            case "click":   // b: button, n: how many times
                int cb = e.TryGetProperty("b", out var cbe) ? cbe.GetInt32() : 0, cn = e.TryGetProperty("n", out var cne) ? cne.GetInt32() : 1;
                for (int i = 0; i < cn; i++) { Native.Mouse(cb == 2 ? 0x0008u : cb == 1 ? 0x0020u : 0x0002u, 0); Native.Mouse(cb == 2 ? 0x0010u : cb == 1 ? 0x0040u : 0x0004u, 0); }
                break;
            case "combo":   // keys: virtual keys pressed together, e.g. [17, 67] = Ctrl+C
                var keys = e.GetProperty("keys").EnumerateArray().Select(k => (ushort)k.GetInt32()).ToArray();
                foreach (var k in keys) Native.Key(k, true);
                foreach (var k in keys.Reverse()) Native.Key(k, false);
                break;
            case "d": case "u":
                int b = e.TryGetProperty("b", out var be) ? be.GetInt32() : 0;
                uint flag = t == "d" ? (b == 2 ? 0x0008u : b == 1 ? 0x0020u : 0x0002u) : (b == 2 ? 0x0010u : b == 1 ? 0x0040u : 0x0004u);
                Native.Mouse(flag, 0);
                break;
            case "w":
                Native.Mouse(0x0800, (int)Math.Round((e.TryGetProperty("d", out var de) ? de.GetDouble() : 1) * 120));
                break;
            case "k":
                Native.Key((ushort)e.GetProperty("vk").GetInt32(), e.GetProperty("down").GetBoolean());
                break;
            case "text":
                foreach (char ch in e.GetProperty("s").GetString() ?? "") { Native.Unicode(ch, true); Native.Unicode(ch, false); }
                break;
        }
    }
}

static class Native
{
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref CURSORINFO pci);
    [DllImport("user32.dll")] public static extern bool DrawIconEx(IntPtr hdc, int x, int y, IntPtr hIcon, int cx, int cy, int step, IntPtr brush, int flags);
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr h, int index, System.Text.StringBuilder sb, int len, out int needed);
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint param, IntPtr v, uint flags);
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint param, out bool v, uint flags);

    /// <summary>The desktop that has the screen now: "Default" is the Operator's own; anything else (or none) is a lock or sign-in screen.</summary>
    public static string InputDesktop()
    {
        var h = OpenInputDesktop(0, false, 0x0001);
        if (h == IntPtr.Zero) return "locked";
        try { var sb = new System.Text.StringBuilder(256); return GetUserObjectInformation(h, 2, sb, 512, out _) ? sb.ToString() : "locked"; }
        finally { CloseDesktop(h); }
    }
    public static bool SaverLocks() { SystemParametersInfo(0x0010, 0, out bool on, 0); SystemParametersInfo(0x0076, 0, out bool secure, 0); return on && secure; }
    public static void NoSaver() { SystemParametersInfo(0x0077, 0, IntPtr.Zero, 3); SystemParametersInfo(0x0011, 0, IntPtr.Zero, 3); }
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);

    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] public struct CURSORINFO { public int cbSize, flags; public IntPtr hCursor; public POINT ptScreenPos; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public int mouseData; public uint dwFlags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }

    public static void Mouse(uint flags, int data)
    {
        var i = new INPUT { type = 0, u = new UNION { mi = new MOUSEINPUT { dwFlags = flags, mouseData = data } } };
        SendInput(1, new[] { i }, Marshal.SizeOf<INPUT>());
    }
    public static void MouseMove(int dx, int dy)
    {
        var i = new INPUT { type = 0, u = new UNION { mi = new MOUSEINPUT { dx = dx, dy = dy, dwFlags = 0x0001 } } };
        SendInput(1, new[] { i }, Marshal.SizeOf<INPUT>());
    }
    public static void Key(ushort vk, bool down)
    {
        bool ext = vk is >= 33 and <= 46 or 91 or 92;   // arrows, Home / End, Page keys, Insert, Delete, the Windows keys
        var i = new INPUT { type = 1, u = new UNION { ki = new KEYBDINPUT { wVk = vk, dwFlags = (down ? 0u : 2u) | (ext ? 1u : 0u) } } };
        SendInput(1, new[] { i }, Marshal.SizeOf<INPUT>());
    }
    public static void Unicode(char ch, bool down)
    {
        var i = new INPUT { type = 1, u = new UNION { ki = new KEYBDINPUT { wScan = ch, dwFlags = 4u | (down ? 0u : 2u) } } };
        SendInput(1, new[] { i }, Marshal.SizeOf<INPUT>());
    }
}
