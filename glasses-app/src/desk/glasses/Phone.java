package desk.glasses;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What the PC cockpit does, on the phone itself: the same shell commands, the same reading of pocket-xr's screens by
 * label. Ported from glasses-cockpit/serve.mjs (the faults it guards against are written there, with dates).
 */
public final class Phone {
    public static final String PXR = "com.hayeco.flipspaces", CHROME = "com.android.chrome", HELPER = "pocketxr_helper";
    /** How a command reaches the phone's shell: over the app's own ADB link, or directly when run as the worker. */
    public interface Shell { String sh(String cmd, int timeoutMs); }
    public final Shell adb;
    public Phone(Shell shell) { this.adb = shell; }

    public interface Log { void line(String state, String text); }   // state: ok | fail | warn | run | info

    public static final class Node { String text = "", desc = ""; boolean checkable, checked; int x1, y1, x2, y2; int cx() { return (x1 + x2) / 2; } int cy() { return (y1 + y2) / 2; } String label() { return text.isEmpty() ? desc : text; } }
    public static final class Disp { public String name; public int id; public int w, h; }

    public String sh(String c) { return adb.sh(c, 25000); }
    static void pause(int ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) { } }
    void tap(int x, int y) { sh("input -d 0 tap " + x + " " + y); }
    void tap(Node n) { tap(n.cx(), n.cy()); }
    /** Along the screen's edge: a swipe down the middle drags pocket-xr's sliders. */
    void scroll(int from, int to) { sh("input -d 0 swipe 30 " + from + " 30 " + to + " 400"); pause(1000); }

    private static String attr(String node, String k) { Matcher m = Pattern.compile(" " + k + "=\"([^\"]*)\"").matcher(node); return m.find() ? m.group(1).replace("&quot;", "\"").replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&") : ""; }
    /** The phone's own screen (display 0) as uiautomator sees it. */
    public List<Node> nodes() {
        String xml = adb.sh("uiautomator dump --windows /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml", 30000);
        // by position, not by a regex over the whole dump: Android's regex engine overflows its stack on a lazy match this long
        int a0 = xml.indexOf("<display id=\"0\">"); if (a0 >= 0) { int e0 = xml.indexOf("</display>", a0); xml = xml.substring(a0, e0 > a0 ? e0 : xml.length()); }
        android.util.Log.i("GlassesDesk", "ui dump " + xml.length() + " chars");
        List<Node> out = new ArrayList<>();
        Matcher m = Pattern.compile("<node\\b[^>]*>").matcher(xml);
        Pattern bp = Pattern.compile("bounds=\"\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]\"");
        while (m.find()) {
            String n = m.group(); Matcher b = bp.matcher(n); if (!b.find()) continue;
            Node x = new Node(); x.text = attr(n, "text"); x.desc = attr(n, "content-desc"); x.checkable = "true".equals(attr(n, "checkable")); x.checked = "true".equals(attr(n, "checked"));
            x.x1 = Integer.parseInt(b.group(1)); x.y1 = Integer.parseInt(b.group(2)); x.x2 = Integer.parseInt(b.group(3)); x.y2 = Integer.parseInt(b.group(4));
            if (x.x2 > x.x1 && x.y2 > x.y1) out.add(x);
        }
        return out;
    }
    static Node find(List<Node> ns, String label) { for (Node n : ns) if (n.label().equalsIgnoreCase(label)) return n; return null; }
    static Node starts(List<Node> ns, String prefix) { for (Node n : ns) if (n.label().toLowerCase().startsWith(prefix.toLowerCase())) return n; return null; }
    static boolean onScreen(Node n) { return n.cy() > 300 && n.cy() < 2100; }

    /** This phone's Tailscale address, "" when Tailscale is off. By interface: the mobile network hands out 100.x addresses too. */
    public String tailscaleIp() {
        Matcher m = Pattern.compile("inet (100\\.[0-9.]+)").matcher(sh("ip -4 -o addr show | grep -E ' (tun[0-9]+|tailscale[0-9]*) '"));
        return m.find() ? m.group(1) : "";
    }

    // ---- what is plugged in, what is open ----
    public Disp glasses() {
        Matcher m = Pattern.compile("DisplayDeviceInfo\\{\"HDMI screen\"[^\\n]*?, (\\d+) x (\\d+)").matcher(sh("dumpsys display | grep DisplayDeviceInfo"));
        if (!m.find()) return null; Disp d = new Disp(); d.name = "glasses"; d.w = Integer.parseInt(m.group(1)); d.h = Integer.parseInt(m.group(2)); return d;
    }
    /** pocket-xr's windows: the virtual displays its helper holds, lowest id first. */
    public List<Disp> panels() {
        List<Disp> out = new ArrayList<>(); List<Integer> seen = new ArrayList<>();
        Matcher m = Pattern.compile("DisplayInfo\\{\"Pocket XR: ([^\"]+)\", displayId (\\d+)").matcher(sh("dumpsys display | grep -E 'DisplayInfo\\{\"Pocket XR'"));
        while (m.find()) { int id = Integer.parseInt(m.group(2)); if (seen.contains(id)) continue; seen.add(id); Disp d = new Disp(); d.name = m.group(1); d.id = id; out.add(d); }
        out.sort((a, b) -> a.id - b.id); return out;
    }
    /** Judged by real windows only: a closed Space is still named elsewhere in the dump. */
    public boolean spaceOpen() { return sh("dumpsys window windows | grep -E '^ *Window #[0-9]+ Window\\{[^}]*flipspaces'").contains("SpaceActivity"); }
    public int battery() { Matcher m = Pattern.compile("level: (\\d+)").matcher(sh("dumpsys battery")); return m.find() ? Integer.parseInt(m.group(1)) : -1; }
    /** The window that has the keyboard: the panel display with a focused window, else the newest. */
    public int focusedPanel() {
        List<Disp> ps = panels(); if (ps.isEmpty()) return -1;
        String d = sh("dumpsys window displays | grep -E 'Display: mDisplayId|mCurrentFocus'"); int cur = -1, hit = -1;
        for (String l : d.split("\\n")) { Matcher a = Pattern.compile("mDisplayId=(\\d+)").matcher(l); if (a.find()) cur = Integer.parseInt(a.group(1)); else if (l.contains("mCurrentFocus=Window")) for (Disp p : ps) if (p.id == cur) hit = cur; }
        return hit >= 0 ? hit : ps.get(ps.size() - 1).id;
    }

    // ---- pocket-xr's trackpad and Menu ----
    private static final Pattern MENU = Pattern.compile("^(Open Control Center|Windows and glasses|Window presets|Pocket XR Settings|New windows |Open a new instance|Flat screen in|Glasses setup check|Open on the glasses|Text size in |Shape of |Adjust all windows|Save current windows|Import layouts|Trackpad and controls|Buy me a beer|Pocket mode)");
    static boolean menuOpen(List<Node> ns) { for (Node n : ns) if (MENU.matcher(n.label()).find()) return true; return false; }
    /** The Menu is a drawer Back does not close; a tap beside it does. */
    List<Node> closeMenu(List<Node> ns) {
        if (ns == null) ns = nodes();
        for (int i = 0; i < 3 && menuOpen(ns); i++) {
            Matcher m = Pattern.compile("(\\d+)x(\\d+)").matcher(sh("wm size -d 0")); int w = 1060, h = 2376; if (m.find()) { w = Integer.parseInt(m.group(1)); h = Integer.parseInt(m.group(2)); }
            tap(w - 22, h / 2); pause(1200); ns = nodes();
        }
        return ns;
    }
    List<Node> trackpad() {
        sh("input -d 0 keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; am start --display 0 -n " + PXR + "/.MainActivity >/dev/null 2>&1"); pause(2200);
        List<Node> ns = closeMenu(nodes());
        for (int i = 0; i < 3 && find(ns, "Recentre") == null && find(ns, "Menu") == null; i++) { sh("input -d 0 keyevent KEYCODE_BACK"); pause(1200); ns = nodes(); }
        return ns;
    }
    public String key(String label) { Node k = find(trackpad(), label); if (k == null) return "no \"" + label + "\" key on pocket-xr's trackpad"; tap(k); pause(1500); return null; }

    /** A switch in pocket-xr's settings screen, by label, optionally inside a group. Returns a note; null result text starts with "!" on failure. */
    public String setting(String label, boolean want, String group) {
        sh("input -d 0 keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; am start --display 0 -a com.hayeco.flipspaces.SETTINGS -n " + PXR + "/.MainActivity >/dev/null 2>&1"); pause(2500);
        List<Node> ns = nodes(); Node r = row(ns, label);
        if (r == null) {
            Node bk = find(ns, "Back"); if (bk != null && bk.cy() < 400 && group == null) { tap(bk); pause(1500); }
            for (int i = 0; i < 5; i++) sh("input -d 0 swipe 30 700 30 2000 250"); pause(900); ns = nodes();
            if (group != null) {
                Node g = null;
                for (int i = 0; i < 12 && g == null; i++) { for (Node n : ns) if (n.label().startsWith(group) && onScreen(n)) { g = n; break; } if (g == null) { scroll(1700, 800); ns = nodes(); } }
                if (g == null) { back(); return "!no \"" + group + "\" group in pocket-xr's settings"; }
                tap(g); pause(1800); ns = nodes();
            }
            for (int i = 0; i < 14 && (r = row(ns, label)) == null; i++) { scroll(1700, 1100); ns = nodes(); }
        }
        if (r == null) { back(); return "!no \"" + label + "\" switch in pocket-xr's settings"; }
        if (r.checked == want) { back(); return "\"" + label + "\" already " + (want ? "on" : "off"); }
        tap(r); pause(1800); Node after = row(nodes(), label); back();
        return after != null && after.checked == want ? "\"" + label + "\" switched " + (want ? "on" : "off") : "!\"" + label + "\" did not switch";
    }
    private static Node row(List<Node> ns, String label) { Node l = null; for (Node n : ns) if (n.label().equals(label) && onScreen(n)) { l = n; break; } if (l == null) return null; for (Node n : ns) if (n.checkable && n.y1 <= l.cy() && l.cy() <= n.y2) return n; return null; }
    private void back() { sh("am start --display 0 -n " + PXR + "/.MainActivity >/dev/null 2>&1"); }

    /** A switch or a choice in the trackpad's Menu. kind "switch": set to want; kind "tap": press the row labelled so. */
    public String menu(String label, String group, boolean isSwitch, boolean want) {
        List<Node> ns = trackpad(); Node menu = find(ns, "Menu"); if (menu == null) return "!no Menu key on pocket-xr's trackpad";
        tap(menu); pause(1500);
        for (int i = 0; i < 3; i++) scroll(700, 2000);
        ns = nodes(); Node hit = null;
        for (int i = 0; i < 9 && hit == null; i++) {
            Node l = null; for (Node n : ns) if (n.label().toLowerCase().startsWith(label.toLowerCase()) && onScreen(n)) { l = n; break; }
            if (l != null && !isSwitch) hit = l;
            if (l != null && isSwitch) for (Node n : ns) if (n.checkable && n.y1 <= l.y1 + 10 && n.y2 >= l.y2 - 10) { hit = n; break; }
            if (hit != null) break;
            if (group != null) { Node c = find(ns, group + ", closed"); if (c != null && c.cy() < 2000) { tap(c); pause(1300); ns = nodes(); continue; } }
            scroll(1700, 1000); ns = nodes();
        }
        if (hit == null) { closeMenu(null); return "!no \"" + label + "\" in pocket-xr's Menu"; }
        String note;
        if (!isSwitch) { tap(hit); pause(1500); note = label + " pressed"; }
        else if (hit.checked == want) note = "\"" + label + "\" already " + (want ? "on" : "off");
        else { tap(hit); pause(1300); note = "\"" + label + "\" switched " + (want ? "on" : "off"); }
        closeMenu(null); pause(isSwitch ? 300 : 2500);
        return note;
    }

    // ---- the things the buttons do ----
    public String fixSettings() {
        String a = setting("3D: windows at real depth", false, "Spatial windows"), b = setting("Recenter follows head tilt", false, null);
        return (a.startsWith("!") || b.startsWith("!") ? "!" : "") + a.replace("!", "") + " · " + b.replace("!", "");
    }
    /** Text size inside every pocket-xr window: the windows' density stepped by delta dpi (more = bigger text, less page). */
    public String zoom(int delta, int onlyDisplay) {
        List<Disp> ps = panels();
        if (ps.isEmpty()) { int h = hdmiId(); if (h < 0) return "!no window is open in the glasses"; Disp d = new Disp(); d.name = "Glasses"; d.id = h; ps.add(d); }   // one-screen mode: the glasses' own display
        StringBuilder sb = new StringBuilder();
        for (Disp p : ps) {
            if (onlyDisplay >= 0 && p.id != onlyDisplay) continue;
            String d = sh("wm density -d " + p.id); Matcher o = Pattern.compile("Override density: (\\d+)").matcher(d), ph = Pattern.compile("Physical density: (\\d+)").matcher(d);
            int cur = o.find() ? Integer.parseInt(o.group(1)) : ph.find() ? Integer.parseInt(ph.group(1)) : 160;
            int next = Math.max(100, Math.min(480, cur + delta)); sh("wm density " + next + " -d " + p.id);
            sb.append(p.name).append(" ").append(cur).append(" → ").append(next).append(" dpi  ");
        }
        return sb.toString().trim();
    }
    /** What was dictated goes to the window with the keyboard: plain text is typed, anything else is pasted from the clipboard. */
    public String type(String text, boolean enter, boolean viaClipboard) {
        int d = focusedPanel(); String on = d >= 0 ? " -d " + d : "";
        if (viaClipboard) sh("input" + on + " keyevent 279");
        else sh("input" + on + " text '" + text.replace("'", "").replace(" ", "%s") + "'");
        if (enter) { pause(300); sh("input" + on + " keyevent 66"); }
        return d >= 0 ? "sent to the window on display " + d : "sent to the phone's own screen (no pocket-xr window is open)";
    }

    /** A one-time hand-over code from the harness (the app mints it with its own sign-in): the glasses' Chrome opens the
     *  harness through it and is signed in without anyone typing the password there. Empty = open the page plainly. */
    public String pin = "";
    public String studio(String base) { return pin.isEmpty() ? base + "/studio?screen=glasses" : base + "/remote?pin=" + pin + "&then=%2Fstudio%3Fscreen%3Dglasses"; }

    /** The glasses as Android sees them: an ordinary second display. -1 when not plugged in. */
    public int hdmiId() { Matcher m = Pattern.compile("DisplayInfo\\{\"HDMI screen\", displayId (\\d+)").matcher(sh("dumpsys display | grep -E 'DisplayInfo\\{\"HDMI screen'")); return m.find() ? Integer.parseInt(m.group(1)) : -1; }

    /**
     * One screen, the glasses' own way: no pocket-xr, no Space. Chrome is opened straight on the glasses' display with the
     * harness as a listening screen, so the glasses' built-in Anchor / Follow (their own chip) holds the picture and the
     * phone stays free for the Remote tab.
     */
    public boolean oneScreen(String base, Log log) {
        Disp g = glasses();
        if (g == null) { log.line("fail", "The glasses are not plugged in. Plug them in and press again."); return false; }
        if (g.w > 1920) { log.line("fail", "The glasses are in 3D or UltraWide (" + g.w + "×" + g.h + "). On the glasses: red button twice → Spatial Screen → UltraWide Mode off, and 3D Mode off."); return false; }
        log.line("ok", "Glasses plugged in: " + g.w + "×" + g.h);
        log.line("run", "Closing pocket-xr's Space (the two screens) and Chrome…");
        sh("am force-stop " + PXR + "; pkill -f '^" + HELPER + "'; am force-stop " + CHROME + "; sleep 3");
        int id = hdmiId(); if (id < 0) { log.line("fail", "The phone lists no display for the glasses."); return false; }
        log.line("ok", "pocket-xr closed; the glasses are display " + id);
        String url = base + "/studio?screen=glasses";
        String r = sh("am start --display " + id + " -a android.intent.action.VIEW -d '" + url + "' -p " + CHROME + " 2>&1; sleep 5");
        String on = sh("dumpsys activity activities | grep -E 'Display #|ActivityRecord\\{' | awk '/Display #/{d=$2} /" + CHROME + "/{print d}' | head -1");
        if (!on.contains("#" + id)) { log.line("fail", "Chrome did not open on the glasses (it is on " + (on.isEmpty() ? "no display" : "display " + on) + "). " + r.replace('\n', ' ')); return false; }
        // Chrome brings its old tabs back and may leave another one in front (seen 27 Dec: the dashboard), and the sign-in
        // cookie is not sent on a page opened from outside Chrome: so the address is typed into the tab that is in front
        sh("input -d " + id + " keycombination 113 40; sleep 1; input -d " + id + " text '" + studio(base) + "'; sleep 1; input -d " + id + " keyevent 66; sleep 4");
        log.line("ok", "The harness (agents) is open on the glasses, listening to the Remote tab");
        log.line("info", "Done. On the glasses: red button once switches Anchor (stays in place) / Follow (moves with your head). Drive it from the Remote tab.");
        return true;
    }

    /** The whole set-up, the PC cockpit's Harness desk sequence on the phone. Stops at the first step that fails. */
    public boolean setup(String base, String repo, Log log) {
        Disp g = glasses();
        if (g == null) { log.line("fail", "The glasses are not plugged in. Plug them in (lying as on a face, or on your head) and press Set up again."); return false; }
        log.line("ok", "Glasses plugged in: " + g.w + "×" + g.h);
        if (g.w > 1920) { log.line("fail", "The glasses are in 3D or UltraWide. On the glasses: red button twice → Spatial Screen → UltraWide Mode off, and 3D Mode off. Then Set up again."); return false; }
        int bat = battery(); log.line(bat >= 0 && bat < 20 ? "warn" : "ok", "Battery " + bat + " %" + (bat < 20 ? ": the glasses draw from the phone" : ""));

        log.line("run", "pocket-xr's settings: its own 3D off, level recentre…");
        String s = fixSettings(); if (s.startsWith("!")) { log.line("fail", s.substring(1)); return false; } log.line("ok", s);

        log.line("run", "A clean start: the Space, its helper and Chrome closed…");
        sh("am force-stop " + PXR + "; pkill -f '^" + HELPER + "'; am force-stop " + CHROME + "; sleep 3");
        if (!panels().isEmpty()) { log.line("fail", "Old windows would not close."); return false; } log.line("ok", "Clean");

        log.line("run", "⚠ Keep the glasses still and upright now. Starting pocket-xr's helper…");
        String pkg = sh("dumpsys package " + PXR + " | grep -E 'versionCode=|appId=|userId='");
        Matcher vc = Pattern.compile("versionCode=(\\d+)").matcher(pkg), uid = Pattern.compile("(?:appId|userId)=(\\d+)").matcher(pkg);
        String apk = sh("pm path " + PXR).split("\\n")[0].replace("package:", "").trim();
        if (!vc.find() || !uid.find() || apk.isEmpty()) { log.line("fail", "pocket-xr is not installed."); return false; }
        String hl = "/data/local/tmp/pocketxr-helper.log";
        String run = "app_process -Djava.class.path='" + apk + "' /system/bin --nice-name=" + HELPER + " 'com.hayeco.flipspaces.platform.helper.HelperMain' '" + PXR + "' " + uid.group(1) + " " + vc.group(1);
        adb.sh("pkill -f '^" + HELPER + "' >/dev/null 2>&1; : >" + hl + "; setsid " + run + " </dev/null >" + hl + " 2>&1 & i=0; while [ $i -lt 50 ] && ! grep -q 'helper starting' " + hl + " 2>/dev/null; do sleep 0.1; i=$((i+1)); done; echo started", 20000);
        pause(1500);
        if (!sh("cat " + hl).contains("binder handed")) log.line("warn", "The helper started but has not reported yet."); else log.line("ok", "Helper running");

        log.line("run", "Opening the Space on the glasses…");
        List<Node> ns = trackpad(); pause(3500);
        if (!spaceOpen()) { Node b = find(trackpad(), "Open the Space"); if (b != null) { tap(b); for (int i = 0; i < 5 && !spaceOpen(); i++) pause(2000); } }
        if (!spaceOpen()) { log.line("fail", "The Space did not open. Is pocket-xr saying \"Plug in your glasses\"? Unplug and replug them, then Set up again."); return false; }
        log.line("ok", "Space open");
        g = glasses(); if (g != null && g.w > 1920) { log.line("fail", "The glasses switched to " + g.w + "×" + g.h + " when the Space opened: 3D / UltraWide is on in the glasses' own menu."); return false; }

        String ni = menu("Open a new instance", "Windows and glasses", true, true); log.line(ni.startsWith("!") ? "warn" : "ok", ni.replace("!", ""));
        List<Disp> ps = panels(); int tries = 0; while (ps.size() < 2 && tries++ < 4) { pause(1500); ps = panels(); }
        if (ps.size() < 2) { log.line("fail", ps.size() + " window(s) in the Space; this version needs pocket-xr to bring back its two Chrome windows. Open two Chrome windows once from pocket-xr's launcher, then Set up again."); return false; }
        log.line("ok", ps.size() + " windows in the Space");

        String ar = menu("Side by side", "Space", false, false); log.line(ar.startsWith("!") ? "warn" : "ok", ar.replace("!", "") + (ar.startsWith("!") ? "" : ": the two windows next to each other"));
        ps = panels(); tries = 0; while (ps.size() < 2 && tries++ < 5) { pause(1500); ps = panels(); }
        if (ps.size() < 2) { log.line("fail", "The windows did not come back after arranging."); return false; }

        StringBuilder cmd = new StringBuilder(); for (Disp p : ps) cmd.append("wm size reset -d ").append(p.id).append("; wm density 160 -d ").append(p.id).append("; "); sh(cmd + "sleep 2");
        log.line("ok", "Both windows on the desktop layout, at their own size (a forced size made clicks land beside the pointer)");

        // "Side by side" puts the first-made window on the RIGHT: the agents go to the newer one (left)
        Disp left = ps.get(ps.size() - 1), right = ps.get(0);
        String agents = studio(base), manage = base + "/api/localview/" + repo + "/app/events-feed/manage/index.html";
        sh("am start --display " + left.id + " -a android.intent.action.VIEW -d '" + agents + "' -p " + CHROME + " >/dev/null 2>&1; sleep 3");
        sh("am start --display " + right.id + " -a android.intent.action.VIEW -d '" + manage + "' -p " + CHROME + " >/dev/null 2>&1; sleep 3");
        // the harness's sign-in cookie is not sent on a page opened from outside Chrome ("Unauthorized"): entering the address again from the address bar sends it
        sh("input -d " + right.id + " keycombination 113 40; sleep 1; input -d " + right.id + " keyevent 66; sleep 2");
        log.line("ok", "Agents opened on the left, the dashboard on the right");
        trackpad();
        log.line("info", "Done. Put the glasses on, look straight ahead and press RECENTRE below. If a page shows the password box, type the harness password there once.");
        return true;
    }
}
