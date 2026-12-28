package desk.glasses;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

/**
 * The jobs that put another app in front (pocket-xr's settings, Recentre, the set-up) run here, outside the app:
 * started through the phone's shell with app_process, the way pocket-xr starts its own helper. The phone's power
 * manager freezes Glasses Desk the moment another app covers it (seen 2026-12-27 on the Honor: cgroup.freeze = 1 within
 * a second, foreground service and battery exemption notwithstanding), so a job run inside the app stops half way.
 * Progress goes to stdout as "state<TAB>text" lines; the app reads them when it is back in front.
 */
public final class Worker {
    /** Every command and every progress line with its time, kept on the phone: after the phone restarted by itself in the
     *  middle of a set-up (2026-12-27 12:59) nothing was left to say which step it was in. */
    static final String TRACE = "/data/local/tmp/glassesdesk-trace.txt";
    static synchronized void trace(String s) { try (java.io.FileWriter w = new java.io.FileWriter(TRACE, true)) { w.write(new java.text.SimpleDateFormat("HH:mm:ss.SSS").format(new java.util.Date()) + "  " + s.replace('\n', ' ').replaceAll("pin=\\d{6}", "pin=******").replaceAll(" \\d{6}$", " ******") + "\n"); } catch (Exception ignored) { } }

    static String sh(String cmd, int timeoutMs) {
        trace("$ " + cmd);
        try {
            Process p = new ProcessBuilder("sh", "-c", cmd).redirectErrorStream(true).start();
            p.getOutputStream().close();
            final ByteArrayOutputStream buf = new ByteArrayOutputStream(); final InputStream in = p.getInputStream();
            Thread t = new Thread(() -> { try { byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0) synchronized (buf) { buf.write(b, 0, n); } } catch (Exception ignored) { } });
            t.setDaemon(true); t.start();
            if (!p.waitFor(timeoutMs, TimeUnit.MILLISECONDS)) p.destroy();
            t.join(1500);
            synchronized (buf) { return new String(buf.toByteArray(), StandardCharsets.UTF_8).trim(); }
        } catch (Exception e) { return ""; }
    }
    static void out(String state, String text) { trace("[" + state + "] " + text); System.out.println(state + "\t" + String.valueOf(text).replace('\n', ' ').replace('\t', ' ')); System.out.flush(); }

    /** Trackpad and Recentre leave pocket-xr's trackpad in front: that is where the hand goes next. */
    static boolean stay;
    public static void main(String[] a) {
        Phone p = new Phone(Worker::sh); String job = a.length > 0 ? a[0] : "";
        new java.io.File(TRACE).delete(); trace("job " + String.join(" ", a));
        try { new ProcessBuilder("sh", "-c", "killall logcat 2>/dev/null; logcat -c; setsid logcat -f /data/local/tmp/glassesdesk-logcat.txt -r 4096 -n 2 -v time '*:W' </dev/null >/dev/null 2>&1 &").start(); } catch (Exception ignored) { }
        out("run", "Starting…");
        try {
            if (("setup".equals(job) && a.length >= 4) || ("onescreen".equals(job) && a.length >= 3)) p.pin = a[a.length - 1].matches("\\d{6}") ? a[a.length - 1] : "";
            if ("setup".equals(job) && a.length >= 3) p.setup(a[1], a[2], Worker::out);
            else if ("onescreen".equals(job) && a.length >= 2) p.oneScreen(a[1], Worker::out);
            else {
                String r;
                if ("settings".equals(job)) { out("run", "pocket-xr's settings: its own 3D off, level recentre…"); r = p.fixSettings(); }
                else if ("trackpad".equals(job)) { stay = true; r = Phone.find(p.trackpad(), "Recentre") != null ? "Trackpad open" : "!pocket-xr's trackpad did not open"; }
                else if ("recentre".equals(job)) { out("run", "Recentre…"); stay = true; String e = p.key("Recentre"); r = e == null ? "Recentre pressed" : "!" + e; }
                else r = "!unknown job " + job;
                out(r.startsWith("!") ? "fail" : "ok", r.replace("!", ""));
            }
        } catch (Throwable e) { out("fail", String.valueOf(e)); }
        if (!stay) sh("am start --display 0 -n desk.glasses/.MainActivity >/dev/null 2>&1", 8000);
        out("end", "");
        System.exit(0);
    }
}
