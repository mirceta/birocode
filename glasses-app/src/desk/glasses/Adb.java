package desk.glasses;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.interfaces.RSAPrivateCrtKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Base64;

/**
 * A small ADB client: this app talks to the phone's OWN debugging service (127.0.0.1:5555) and so gets the same shell
 * the PC cockpit has. One connection, one shell command at a time. The phone asks once whether to trust this app's key.
 */
public final class Adb implements Phone.Shell {
    private static final int CNXN = 0x4e584e43, AUTH = 0x48545541, OPEN = 0x4e45504f, OKAY = 0x59414b4f, CLSE = 0x45534c43, WRTE = 0x45545257;
    private static final byte[] SHA1_PREFIX = { 0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02, 0x1a, 0x05, 0x00, 0x04, 0x14 };

    private final File keyFile; private final String host; private final int port;
    private Socket sock; private DataInputStream in; private OutputStream out; private int nextId = 1;
    public volatile String state = "not connected";

    public Adb(File dir, String host, int port) { this.keyFile = new File(dir, "adbkey.pk8"); this.host = host; this.port = port; }

    private static final class Msg { int cmd, a0, a1; byte[] data = new byte[0]; }

    private void send(int cmd, int a0, int a1, byte[] data) throws Exception {
        int sum = 0; for (byte b : data) sum += b & 0xff;
        ByteBuffer h = ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN);
        h.putInt(cmd).putInt(a0).putInt(a1).putInt(data.length).putInt(sum).putInt(~cmd);
        out.write(h.array()); if (data.length > 0) out.write(data); out.flush();
    }
    private Msg read() throws Exception {
        byte[] h = new byte[24]; in.readFully(h);
        ByteBuffer b = ByteBuffer.wrap(h).order(ByteOrder.LITTLE_ENDIAN);
        Msg m = new Msg(); m.cmd = b.getInt(); m.a0 = b.getInt(); m.a1 = b.getInt(); int len = b.getInt();
        if (len < 0 || len > (1 << 22)) throw new Exception("bad packet");
        m.data = new byte[len]; in.readFully(m.data); return m;
    }

    private PrivateKey key() throws Exception {
        if (keyFile.exists()) return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Files.readAllBytes(keyFile.toPath())));
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA"); g.initialize(2048); KeyPair kp = g.generateKeyPair();
        Files.write(keyFile.toPath(), kp.getPrivate().getEncoded()); return kp.getPrivate();
    }
    /** The public key in the form adbd wants: 64 words, n0inv, n and R^2 mod n little-endian, the exponent; base64, then a name. */
    private static byte[] adbPublicKey(RSAPrivateCrtKey k) {
        BigInteger n = k.getModulus(), r32 = BigInteger.ONE.shiftLeft(32);
        BigInteger n0inv = n.mod(r32).modInverse(r32).negate().mod(r32);
        BigInteger rr = BigInteger.ONE.shiftLeft(2048).modPow(BigInteger.valueOf(2), n);
        ByteBuffer b = ByteBuffer.allocate(4 + 4 + 256 + 256 + 4).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(64).putInt(n0inv.intValue());
        putLe(b, n); putLe(b, rr); b.putInt(k.getPublicExponent().intValue());
        String s = Base64.getEncoder().encodeToString(b.array()) + " glassesdesk@phone\0";
        return s.getBytes(StandardCharsets.US_ASCII);
    }
    private static void putLe(ByteBuffer b, BigInteger v) {
        byte[] be = v.toByteArray(); byte[] le = new byte[256];
        for (int i = 0; i < 256 && i < be.length; i++) le[i] = be[be.length - 1 - i];
        b.put(le);
    }

    /** Connects and authenticates. Returns null when ready, else why not (the trust question may be on the phone's screen). */
    public synchronized String connect() {
        close();
        try {
            state = "connecting";
            sock = new Socket(); sock.connect(new InetSocketAddress(host, port), 4000); sock.setTcpNoDelay(true);
            in = new DataInputStream(sock.getInputStream()); out = sock.getOutputStream();
            send(CNXN, 0x01000000, 4096, "host::\0".getBytes(StandardCharsets.US_ASCII));
            PrivateKey pk = key(); boolean signed = false;
            sock.setSoTimeout(60000);   // the trust dialog waits for a human
            for (;;) {
                Msg m = read();
                if (m.cmd == CNXN) { sock.setSoTimeout(0); state = "connected"; return null; }
                if (m.cmd != AUTH) continue;
                if (m.a0 == 1 && !signed) {
                    Signature s = Signature.getInstance("NONEwithRSA"); s.initSign(pk);
                    byte[] d = new byte[SHA1_PREFIX.length + m.data.length];
                    System.arraycopy(SHA1_PREFIX, 0, d, 0, SHA1_PREFIX.length); System.arraycopy(m.data, 0, d, SHA1_PREFIX.length, m.data.length);
                    s.update(d); send(AUTH, 2, 0, s.sign()); signed = true;
                } else if (m.a0 == 1) {
                    state = "waiting: allow this app on the phone (\"Allow USB debugging?\")";
                    send(AUTH, 3, 0, adbPublicKey((RSAPrivateCrtKey) pk));
                }
            }
        } catch (Exception e) {
            close();
            String why = e instanceof java.net.ConnectException ? "the phone's debugging port 5555 is closed (it closes at every restart: plug the phone into the PC once and reconnect there)" : String.valueOf(e.getMessage() == null ? e : e.getMessage());
            state = "not connected: " + why; return why;
        }
    }

    public synchronized boolean connected() { return sock != null && sock.isConnected() && !sock.isClosed(); }
    public synchronized void close() { try { if (sock != null) sock.close(); } catch (Exception ignored) { } sock = null; }

    /** Runs one shell command and returns its output (stdout and stderr together). Reconnects once if the link dropped. */
    public synchronized String sh(String cmd, int timeoutMs) {
        for (int attempt = 0; attempt < 2; attempt++) {
            if (!connected() && connect() != null) return "";
            try { return run(cmd, timeoutMs); } catch (Exception e) { close(); }
        }
        return "";
    }
    public String sh(String cmd) { return sh(cmd, 25000); }

    private String run(String cmd, int timeoutMs) throws Exception {
        int local = nextId++; sock.setSoTimeout(timeoutMs);
        send(OPEN, local, 0, ("shell:" + cmd + "\0").getBytes(StandardCharsets.UTF_8));
        ByteArrayOutputStream buf = new ByteArrayOutputStream(); int remote = 0;
        for (;;) {
            Msg m = read();
            if (m.a1 != local && m.cmd != CLSE) continue;
            if (m.cmd == OKAY) { remote = m.a0; }
            else if (m.cmd == WRTE) { buf.write(m.data); send(OKAY, local, m.a0, new byte[0]); }
            else if (m.cmd == CLSE) { if (m.a1 == local || m.a1 == 0) { try { send(CLSE, local, m.a0, new byte[0]); } catch (Exception ignored) { } break; } }
        }
        sock.setSoTimeout(0);
        return new String(buf.toByteArray(), StandardCharsets.UTF_8).trim();
    }
}
