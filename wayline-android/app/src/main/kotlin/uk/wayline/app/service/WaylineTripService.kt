package uk.wayline.app.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import uk.wayline.app.MainActivity
import uk.wayline.app.R

object TripServiceBridge {
  @Volatile
  var onEndTripFromNotification: (() -> Unit)? = null
}

/**
 * Foreground Location Service keeping active Wayline trips alive when the screen locks
 * or the commuter switches apps, posting a live lock-screen step card + vibration alerts
 * when approaching an alighting stop or when a disruption reroutes the journey.
 */
class WaylineTripService : Service() {

  companion object {
    private const val CHANNEL_ONGOING = "wayline_active_trip"
    private const val CHANNEL_ALERTS = "wayline_trip_alerts"
    private const val NOTIF_ID_ONGOING = 4201
    private const val NOTIF_ID_ALERT = 4202

    private const val ACTION_START_OR_UPDATE = "uk.wayline.app.action.START_OR_UPDATE_TRIP"
    private const val ACTION_ALERT = "uk.wayline.app.action.TRIP_ALERT"
    private const val ACTION_END_TRIP = "uk.wayline.app.action.END_TRIP"

    private const val EXTRA_TITLE = "extra_title"
    private const val EXTRA_SUBTITLE = "extra_subtitle"
    private const val EXTRA_ETA = "extra_eta"

    fun startOrUpdate(context: Context, title: String, subtitle: String, eta: String) {
      val intent = Intent(context, WaylineTripService::class.java).apply {
        action = ACTION_START_OR_UPDATE
        putExtra(EXTRA_TITLE, title)
        putExtra(EXTRA_SUBTITLE, subtitle)
        putExtra(EXTRA_ETA, eta)
      }
      runCatching {
        ContextCompat.startForegroundService(context, intent)
      }
    }

    fun sendAlert(context: Context, title: String, detail: String) {
      val intent = Intent(context, WaylineTripService::class.java).apply {
        action = ACTION_ALERT
        putExtra(EXTRA_TITLE, title)
        putExtra(EXTRA_SUBTITLE, detail)
      }
      runCatching {
        context.startService(intent)
      }
    }

    fun stop(context: Context) {
      runCatching {
        context.stopService(Intent(context, WaylineTripService::class.java))
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    ensureNotificationChannels()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_END_TRIP -> {
        TripServiceBridge.onEndTripFromNotification?.invoke()
        stopSelf()
        return START_NOT_STICKY
      }
      ACTION_ALERT -> {
        val title = intent.getStringExtra(EXTRA_TITLE).orEmpty()
        val detail = intent.getStringExtra(EXTRA_SUBTITLE).orEmpty()
        if (title.isNotBlank()) {
          postHeadsUpAlert(title, detail)
        }
        return START_STICKY
      }
      else -> {
        val title = intent?.getStringExtra(EXTRA_TITLE) ?: "Active Wayline journey"
        val subtitle = intent?.getStringExtra(EXTRA_SUBTITLE) ?: "Monitoring live GPS & TfL status"
        val eta = intent?.getStringExtra(EXTRA_ETA).orEmpty()
        val notif = buildOngoingNotification(title, subtitle, eta)
        runCatching {
          val serviceType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
          } else {
            0
          }
          ServiceCompat.startForeground(this, NOTIF_ID_ONGOING, notif, serviceType)
        }.onFailure {
          // Graceful fallback if OS revoked background/location permission
          stopSelf()
        }
        return START_STICKY
      }
    }
  }

  override fun onDestroy() {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
    nm?.cancel(NOTIF_ID_ONGOING)
    super.onDestroy()
  }

  private fun ensureNotificationChannels() {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

    val ongoing = NotificationChannel(
      CHANNEL_ONGOING,
      "Active journey progress",
      NotificationManager.IMPORTANCE_LOW
    ).apply {
      description = "Live lock-screen next step and ETA while navigating"
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }

    val alerts = NotificationChannel(
      CHANNEL_ALERTS,
      "Stop & disruption alerts",
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = "Vibration alerts when approaching your stop or when a disruption reroutes you"
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 220, 110, 260)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }

    nm.createNotificationChannel(ongoing)
    nm.createNotificationChannel(alerts)
  }

  private fun buildOngoingNotification(title: String, subtitle: String, eta: String): Notification {
    val openIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val openPending = PendingIntent.getActivity(
      this,
      100,
      openIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val endIntent = Intent(this, WaylineTripService::class.java).apply {
      action = ACTION_END_TRIP
    }
    val endPending = PendingIntent.getService(
      this,
      101,
      endIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val header = if (eta.isNotBlank()) "$title · $eta" else title

    return NotificationCompat.Builder(this, CHANNEL_ONGOING)
      .setSmallIcon(R.drawable.ic_stat_wayline)
      .setColor(0xFF003FF7.toInt())
      .setContentTitle(header)
      .setContentText(subtitle)
      .setStyle(NotificationCompat.BigTextStyle().bigText(subtitle))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentIntent(openPending)
      .addAction(0, "End trip", endPending)
      .build()
  }

  private fun postHeadsUpAlert(title: String, detail: String) {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    val openIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val openPending = PendingIntent.getActivity(
      this,
      102,
      openIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val notif = NotificationCompat.Builder(this, CHANNEL_ALERTS)
      .setSmallIcon(R.drawable.ic_stat_wayline)
      .setColor(0xFF003FF7.toInt())
      .setContentTitle(title)
      .setContentText(detail)
      .setStyle(NotificationCompat.BigTextStyle().bigText(detail))
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setVibrate(longArrayOf(0, 220, 110, 260))
      .setContentIntent(openPending)
      .build()

    runCatching { nm.notify(NOTIF_ID_ALERT, notif) }
  }
}
