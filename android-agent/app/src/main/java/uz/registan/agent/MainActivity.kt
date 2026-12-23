package uz.registan.agent

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class MainActivity : Activity() {
    private lateinit var log: TextView
    private val h = Handler(Looper.getMainLooper())

    private fun field(root: LinearLayout, hint: String, key: String, pw: Boolean = false, multi: Boolean = false): EditText {
        val e = EditText(this).apply {
            this.hint = hint
            setText(Prefs.get(this@MainActivity, key))
            inputType = if (pw) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else if (multi) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE else InputType.TYPE_CLASS_TEXT
        }
        root.addView(e); return e
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(32, 56, 32, 24) }
        root.addView(TextView(this).apply { text = "📞 Registan Telefon Agenti"; textSize = 20f })
        val gem = field(root, "Gemini API kaliti", "gemini", pw = true)
        val key = field(root, "Agent kaliti (markaz botidan)", "agentkey", pw = true)
        val phone = field(root, "Telefon (+998...)", "phone")
        val name = field(root, "Ism (ixtiyoriy)", "name")
        val goal = field(root, "Topshiriq (agent nima haqida gaplashsin)", "goal", multi = true)
        fun save() {
            Prefs.put(this, "gemini", gem.text.toString().trim()); Prefs.put(this, "agentkey", key.text.toString().trim())
            Prefs.put(this, "phone", phone.text.toString().trim()); Prefs.put(this, "name", name.text.toString().trim()); Prefs.put(this, "goal", goal.text.toString().trim())
        }
        root.addView(Button(this).apply { text = "📞 Qo'ng'iroq qilish (qo'lda)"; setOnClickListener {
            save()
            if (gem.text.isBlank() || phone.text.isBlank() || goal.text.isBlank()) { AgentLog.add("Gemini kalit, telefon va topshiriqni kiriting"); return@setOnClickListener }
            startForegroundService(Intent(this@MainActivity, AgentService::class.java).setAction("MANUAL").putExtra("phone", phone.text.toString().trim()).putExtra("name", name.text.toString().trim()).putExtra("goal", goal.text.toString().trim()))
        } })
        root.addView(Button(this).apply { text = "🤖 Botlar navbatini yoqish"; setOnClickListener {
            save()
            if (gem.text.isBlank() || key.text.isBlank()) { AgentLog.add("Gemini va agent kalitini kiriting"); return@setOnClickListener }
            startForegroundService(Intent(this@MainActivity, AgentService::class.java).setAction("QUEUE"))
        } })
        root.addView(Button(this).apply { text = "⛔ To'xtatish"; setOnClickListener { startService(Intent(this@MainActivity, AgentService::class.java).setAction("STOP")) } })
        log = TextView(this).apply { textSize = 14f }
        root.addView(ScrollView(this).apply { addView(log) }, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        requestPermissions(arrayOf(Manifest.permission.CALL_PHONE, Manifest.permission.ANSWER_PHONE_CALLS, Manifest.permission.READ_PHONE_STATE, Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS), 1)
        h.post(object : Runnable { override fun run() { log.text = AgentLog.text(); h.postDelayed(this, 1000) } })
    }
}
