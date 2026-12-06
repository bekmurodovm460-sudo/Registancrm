package uz.registan.micprobe

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.net.Uri
import android.os.Bundle
import android.telephony.TelephonyManager
import android.text.InputType
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlin.concurrent.thread
import kotlin.math.abs
import kotlin.math.sqrt

/** Sinov: qo'ng'iroq paytida ilova mikrofondan ovoz ola oladimi? */
class MainActivity : Activity() {
    private lateinit var phone: EditText
    private lateinit var log: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(32, 64, 32, 32) }
        root.addView(TextView(this).apply {
            text = "1) Raqam yozing → 📞 Qo'ng'iroq.\n2) Ko'tarilgach telefon karnayini yoqing, shu ilovaga qayting (so'nggi ilovalar).\n3) 🎤 tugmasini bosing va 12 soniya davomida suhbatdosh gapirsin (yoki o'zingiz gapiring).\nQo'ng'iroqsiz ham sinab, natijalarni solishtiring."
        })
        phone = EditText(this).apply { hint = "+998..."; inputType = InputType.TYPE_CLASS_PHONE }
        root.addView(phone)
        root.addView(Button(this).apply { text = "📞 Qo'ng'iroq qilish"; setOnClickListener { call() } })
        root.addView(Button(this).apply { text = "🎤 Mikrofonni tekshirish (12 s)"; setOnClickListener { probe() } })
        log = TextView(this).apply { textSize = 15f }
        root.addView(ScrollView(this).apply { addView(log) })
        setContentView(root)
        requestPermissions(arrayOf(Manifest.permission.CALL_PHONE, Manifest.permission.RECORD_AUDIO, Manifest.permission.READ_PHONE_STATE), 1)
    }

    private fun say(s: String) = runOnUiThread { log.append(s + "\n") }

    private fun callState(): String = try {
        when ((getSystemService(TELEPHONY_SERVICE) as TelephonyManager).callState) {
            TelephonyManager.CALL_STATE_OFFHOOK -> "qo'ng'iroq BOR"
            TelephonyManager.CALL_STATE_RINGING -> "jiringlayapti"
            else -> "qo'ng'iroq YO'Q"
        }
    } catch (e: Exception) { "holat noma'lum" }

    private fun call() {
        val n = phone.text.toString().trim()
        if (n.isEmpty()) { say("Raqam yozing"); return }
        try { startActivity(Intent(Intent.ACTION_CALL, Uri.parse("tel:$n"))) } catch (e: Exception) { say("Qo'ng'iroq xatosi: ${e.message}") }
    }

    private fun probe() {
        say("— Sinov boshlandi: ${callState()} —")
        thread {
            val sources = listOf("MIC" to MediaRecorder.AudioSource.MIC, "VOICE_RECOGNITION" to MediaRecorder.AudioSource.VOICE_RECOGNITION, "VOICE_COMMUNICATION" to MediaRecorder.AudioSource.VOICE_COMMUNICATION)
            for ((name, src) in sources) {
                try {
                    val rate = 16000
                    val buf = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT) * 2
                    val rec = AudioRecord(src, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, buf)
                    if (rec.state != AudioRecord.STATE_INITIALIZED) { say("$name: ochilmadi"); rec.release(); continue }
                    rec.startRecording()
                    val data = ShortArray(buf / 2)
                    var peak = 0; var sum = 0.0; var cnt = 0L
                    val end = System.currentTimeMillis() + 4000
                    while (System.currentTimeMillis() < end) {
                        val r = rec.read(data, 0, data.size)
                        for (i in 0 until r) { val v = abs(data[i].toInt()); if (v > peak) peak = v; sum += v.toDouble() * v; cnt++ }
                    }
                    rec.stop(); rec.release()
                    val rms = if (cnt > 0) sqrt(sum / cnt).toInt() else 0
                    val verdict = if (peak == 0) "❌ JIMLIK (bloklangan)" else if (peak < 300) "⚠️ juda past" else "✅ ISHLAYDI"
                    say("$name: peak=$peak rms=$rms → $verdict")
                } catch (e: Exception) { say("$name xato: ${e.message}") }
            }
            say("— Tugadi —")
        }
    }
}
