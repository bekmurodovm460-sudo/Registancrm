package uz.registan.agent

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.telecom.TelecomManager
import android.telephony.TelephonyManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.URLEncoder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

data class Job(val id: Long, val phone: String, val name: String, val goal: String)
data class CallResult(val status: String, val outcome: String, val summary: String, val seconds: Int)

/** Bitta qo'ng'iroq: teradi → gapiradi (Google TTS) → tinglaydi (SpeechRecognizer) → Gemini bilan suhbat → natija. */
class Engine(private val ctx: Context) {
    private val main = Handler(Looper.getMainLooper())
    private val model = "gemini-2.0-flash"
    private val maxTurns = 12
    private val waitAfterDialSec = 12

    private fun log(s: String) = AgentLog.add(s)

    private fun systemPrompt(j: Job) = """Siz "Registan o'quv markazi" nomidan telefonda gaplashayotgan muloyim yordamchisiz. O'ZBEK tilida (lotin) gaplashing.
Suhbatdosh: ${j.name.ifBlank { "noma'lum" }}. Topshiriq: ${j.goal}

Qoidalar: javob OVOZ bilan o'qiladi — 1-2 qisqa gap, emoji/belgi/ro'yxat yo'q, raqamlarni so'z bilan yozing.
Faqat topshiriq doirasida gapiring, bilmasangiz o'ylab topmang ("operatorimiz aniqlab qo'ng'iroq qiladi" deng).
Narx va va'da bermang. Robot ekanligingiz so'ralsa: "Men sun'iy intellekt yordamchisiman".
Maqsadga erishilsa, rad etilsa yoki gaplashib bo'lmasa — xayrlashing va javobingiz OXIRIGA alohida so'z qo'shing:
[YAKUN:success] (maqsadga erishildi/ha) yoki [YAKUN:no] (yo'q/kela olmaydi) yoki [YAKUN:callback] (operator qayta qo'ng'iroq qilsin) yoki [YAKUN:refused] (qo'ng'iroq qilmang)."""

    private fun gemini(j: Job, history: List<Pair<String, String>>): String {
        val merged = mutableListOf("user" to "(qo'ng'iroq boshlandi)")
        for ((who, t) in history) {
            val role = if (who == "agent") "model" else "user"
            if (merged.last().first == role) merged[merged.lastIndex] = role to (merged.last().second + " " + t) else merged.add(role to t)
        }
        val contents = JSONArray()
        merged.forEach { (r, t) -> contents.put(JSONObject().put("role", r).put("parts", JSONArray().put(JSONObject().put("text", t)))) }
        val body = JSONObject()
            .put("systemInstruction", JSONObject().put("parts", JSONArray().put(JSONObject().put("text", systemPrompt(j)))))
            .put("contents", contents)
            .put("generationConfig", JSONObject().put("maxOutputTokens", 200).put("temperature", 0.4))
        val key = Prefs.get(ctx, "gemini")
        val (code, text) = Http.request("https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent?key=$key", "POST", mapOf("Content-Type" to "application/json"), body.toString())
        if (code != 200) throw RuntimeException("Gemini $code: ${text.take(120)}")
        return JSONObject(text).getJSONArray("candidates").getJSONObject(0).getJSONObject("content").getJSONArray("parts").getJSONObject(0).getString("text").trim()
    }

    private fun summarize(history: List<Pair<String, String>>): String {
        if (history.isEmpty()) return ""
        return try {
            val txt = history.joinToString("\n") { (if (it.first == "agent") "Agent: " else "Ota-ona: ") + it.second }
            val body = JSONObject().put("contents", JSONArray().put(JSONObject().put("role", "user").put("parts", JSONArray().put(JSONObject().put("text", "Telefon suhbatini 1 qisqa gapda (o'zbekcha) xulosa qiling:\n$txt"))))).put("generationConfig", JSONObject().put("maxOutputTokens", 80))
            val key = Prefs.get(ctx, "gemini")
            val (_, text) = Http.request("https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent?key=$key", "POST", mapOf("Content-Type" to "application/json"), body.toString())
            JSONObject(text).getJSONArray("candidates").getJSONObject(0).getJSONObject("content").getJSONArray("parts").getJSONObject(0).getString("text").trim().take(200)
        } catch (e: Exception) { history.last().second.take(200) }
    }

    // 🔊 Google tarjima ovozi (o'zbekcha, bepul); matn ≤180 belgilik bo'laklarga bo'linadi
    private fun chunks(t: String): List<String> {
        val out = mutableListOf<String>(); var cur = StringBuilder()
        for (w in t.split(Regex("\\s+"))) {
            if (cur.length + w.length + 1 > 180 && cur.isNotEmpty()) { out.add(cur.toString()); cur = StringBuilder() }
            if (cur.isNotEmpty()) cur.append(' '); cur.append(w)
        }
        if (cur.isNotEmpty()) out.add(cur.toString())
        return out
    }

    private fun speak(text: String) {
        log("🤖 $text")
        for (part in chunks(text)) {
            try {
                val url = URL_TTS + URLEncoder.encode(part, "UTF-8")
                val c = java.net.URL(url).openConnection() as java.net.HttpURLConnection
                c.setRequestProperty("User-Agent", "Mozilla/5.0")
                val f = File(ctx.cacheDir, "tts.mp3")
                c.inputStream.use { i -> f.outputStream().use { o -> i.copyTo(o) } }
                val done = CountDownLatch(1)
                val mp = MediaPlayer()
                mp.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                mp.setDataSource(f.absolutePath)
                mp.setOnCompletionListener { done.countDown() }
                mp.setOnErrorListener { _, _, _ -> done.countDown(); true }
                mp.prepare(); mp.start()
                done.await(30, TimeUnit.SECONDS)
                mp.release()
            } catch (e: Exception) { log("⚠️ Ovoz xatosi: ${e.message}") }
        }
    }

    // 👂 Suhbatdosh gapini matnga aylantirish (Android SpeechRecognizer, uz-UZ)
    private fun listen(): String {
        val latch = CountDownLatch(1)
        var result = ""
        var rec: SpeechRecognizer? = null
        main.post {
            try {
                rec = SpeechRecognizer.createSpeechRecognizer(ctx)
                rec!!.setRecognitionListener(object : RecognitionListener {
                    override fun onResults(r: Bundle?) { result = r?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""; latch.countDown() }
                    override fun onError(e: Int) { latch.countDown() }
                    override fun onReadyForSpeech(p: Bundle?) {}
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(v: Float) {}
                    override fun onBufferReceived(b: ByteArray?) {}
                    override fun onEndOfSpeech() {}
                    override fun onPartialResults(p: Bundle?) {}
                    override fun onEvent(t: Int, p: Bundle?) {}
                })
                rec!!.startListening(android.content.Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "uz-UZ")
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
                })
            } catch (e: Exception) { log("⚠️ Eshitish xatosi: ${e.message}"); latch.countDown() }
        }
        latch.await(15, TimeUnit.SECONDS)
        main.post { try { rec?.cancel(); rec?.destroy() } catch (_: Exception) {} }
        return result
    }

    private fun speaker(on: Boolean) {
        try { (ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager).isSpeakerphoneOn = on } catch (e: Exception) { log("⚠️ Karnay: ${e.message}") }
    }

    private fun hangup() {
        try { (ctx.getSystemService(Context.TELECOM_SERVICE) as TelecomManager).endCall() } catch (e: Exception) { log("⚠️ Tugatish: ${e.message}") }
    }

    private fun callState(): Int = try { (ctx.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager).callState } catch (e: Exception) { TelephonyManager.CALL_STATE_IDLE }

    fun run(j: Job): CallResult {
        val t0 = System.currentTimeMillis()
        log("📞 ${j.phone} ${j.name}")
        val history = mutableListOf<Pair<String, String>>()
        var outcome = "unclear"
        try {
            (ctx.getSystemService(Context.TELECOM_SERVICE) as TelecomManager).placeCall(Uri.fromParts("tel", j.phone, null), Bundle())
        } catch (e: Exception) { log("❌ Terib bo'lmadi: ${e.message}"); return CallResult("failed", "", "terib bo'lmadi: ${e.message}", 0) }
        var waited = 0
        while (callState() != TelephonyManager.CALL_STATE_OFFHOOK && waited < 15) { Thread.sleep(1000); waited++ }
        Thread.sleep(waitAfterDialSec * 1000L)
        speaker(true)
        try {
            for (turn in 0 until maxTurns) {
                var reply = gemini(j, history)
                var end: String? = null
                val m = Regex("\\[YAKUN:(\\w+)]").find(reply)
                if (m != null) { end = m.groupValues[1]; reply = reply.substring(0, m.range.first).trim() }
                history.add("agent" to reply)
                speak(reply)
                if (end != null) { outcome = end; break }
                var heard = listen()
                if (heard.isBlank()) heard = listen()
                if (heard.isBlank()) { outcome = "no_reply"; break }
                log("👤 $heard")
                history.add("user" to heard)
            }
        } catch (e: Exception) { log("❌ ${e.message}"); hangup(); speaker(false); return CallResult("failed", "", e.message ?: "xato", ((System.currentTimeMillis() - t0) / 1000).toInt()) }
        hangup(); speaker(false)
        val sec = ((System.currentTimeMillis() - t0) / 1000).toInt()
        val summary = summarize(history)
        log("✅ Natija: $outcome — $summary")
        return if (outcome == "no_reply") CallResult("no_answer", "", "javob bermadi", sec) else CallResult("answered", outcome, summary, sec)
    }

    companion object { const val URL_TTS = "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=uz&q=" }
}
