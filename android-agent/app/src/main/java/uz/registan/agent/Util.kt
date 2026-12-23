package uz.registan.agent

import android.content.Context
import java.net.HttpURLConnection
import java.net.URL

object AgentLog {
    private val lines = ArrayDeque<String>()
    @Synchronized fun add(s: String) { lines.addLast(s); while (lines.size > 200) lines.removeFirst() }
    @Synchronized fun text(): String = lines.joinToString("\n")
}

object Prefs {
    const val DEFAULT_URL = "https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/phone-queue"
    fun get(c: Context, k: String, d: String = ""): String = c.getSharedPreferences("cfg", 0).getString(k, d) ?: d
    fun put(c: Context, k: String, v: String) { c.getSharedPreferences("cfg", 0).edit().putString(k, v).apply() }
}

object Http {
    fun request(url: String, method: String = "GET", headers: Map<String, String> = emptyMap(), body: String? = null, timeoutMs: Int = 30000): Pair<Int, String> {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = timeoutMs; c.readTimeout = timeoutMs
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body.toByteArray()) } }
        val code = c.responseCode
        val text = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.readText() ?: ""
        return code to text
    }
}
