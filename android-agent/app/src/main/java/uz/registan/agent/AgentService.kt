package uz.registan.agent

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import org.json.JSONObject

/** Fon xizmati: botlar navbatini tinglaydi (phone-queue) va qo'ng'iroqlarni bajaradi; qo'lda qo'ng'iroq ham shu yerda. */
class AgentService : Service() {
    @Volatile private var running = false
    private var worker: Thread? = null
    private var wake: PowerManager.WakeLock? = null

    override fun onBind(i: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            "STOP" -> { running = false; AgentLog.add("⏹ To'xtatildi"); stopForeground(true); stopSelf(); return START_NOT_STICKY }
            "MANUAL" -> {
                startFg("Qo'ng'iroq qilinmoqda")
                val j = Job(0, intent.getStringExtra("phone") ?: "", intent.getStringExtra("name") ?: "", intent.getStringExtra("goal") ?: "")
                Thread { try { Engine(applicationContext).run(j) } finally { if (!running) { stopForeground(true); stopSelf() } } }.start()
            }
            else -> if (!running) { startFg("Botlar navbati tinglanmoqda"); running = true; worker = Thread { loop() }.also { it.start() } }
        }
        return START_STICKY
    }

    private fun startFg(text: String) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(NotificationChannel("agent", "Telefon agenti", NotificationManager.IMPORTANCE_LOW))
        val n = Notification.Builder(this, "agent").setContentTitle("📞 Telefon agenti").setContentText(text).setSmallIcon(android.R.drawable.sym_call_outgoing).build()
        startForeground(1, n)
        if (wake == null) wake = (getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "agent:wake").also { it.acquire(12 * 3600_000L) }
    }

    private fun loop() {
        AgentLog.add("🤖 Botlar navbati tinglanmoqda…")
        val url = Prefs.get(this, "url", Prefs.DEFAULT_URL)
        val hdr = mapOf("x-agent-key" to Prefs.get(this, "agentkey"), "Content-Type" to "application/json")
        while (running) {
            try {
                val (code, text) = Http.request(url, "POST", hdr, """{"action":"next"}""")
                if (code != 200) { AgentLog.add("⚠️ Navbat: HTTP $code ${text.take(80)}"); Thread.sleep(30000); continue }
                val job = JSONObject(text).optJSONObject("job")
                if (job == null) { Thread.sleep(20000); continue }
                val j = Job(job.getLong("id"), job.getString("phone"), job.optString("name"), job.getString("goal"))
                val r = Engine(applicationContext).run(j)
                val body = JSONObject().put("action", "result").put("id", j.id).put("status", r.status).put("outcome", r.outcome).put("summary", r.summary).put("duration", r.seconds)
                Http.request(url, "POST", hdr, body.toString())
                Thread.sleep(30000)
            } catch (e: Exception) { AgentLog.add("⚠️ ${e.message}"); try { Thread.sleep(30000) } catch (_: InterruptedException) {} }
        }
    }

    override fun onDestroy() { running = false; wake?.let { if (it.isHeld) it.release() }; super.onDestroy() }
}
