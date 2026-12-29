package desk.glasses;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.os.IBinder;

/** Keeps the app's process running while it works in another app (pocket-xr, Chrome).
 *  Without it Android freezes the process the moment the app leaves the screen, and a job stops half way. */
public class KeepAlive extends Service {
    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("work", "Working", NotificationManager.IMPORTANCE_LOW));
        Notification n = new Notification.Builder(this, "work").setContentTitle("Glasses Desk").setContentText("Tap to come back from the trackpad").setContentIntent(android.app.PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), android.app.PendingIntent.FLAG_IMMUTABLE)).setSmallIcon(android.R.drawable.ic_menu_view).setOngoing(true).build();
        startForeground(1, n);
        return START_STICKY;
    }
}
