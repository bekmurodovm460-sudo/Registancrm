package uz.registan.imtihon

import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Supabase «miniapp» funksiyasiga so'rovlar (kirish, sozlama). Kalit — ochiq publishable kalit (web/config.js dagi bilan bir xil). */
object Api {
    const val SUPABASE_URL = "https://bbnakgvgoydahagiwltn.supabase.co"
    private const val KEY = "sb_publishable_1Lntk6MMjadY3LSRoEr1Kg_3_FWnRi6"
    private const val FN = "$SUPABASE_URL/functions/v1/miniapp"

    private val pool = Executors.newFixedThreadPool(2)
    private val main = Handler(Looper.getMainLooper())

    /** Fon oqimida POST; natija asosiy oqimda. Tarmoq xatosida {ok:false, net:true}. */
    fun call(action: String, body: JSONObject = JSONObject(), cb: (JSONObject) -> Unit) {
        body.put("action", action)
        pool.execute {
            val out = try { post(body) } catch (e: Exception) {
                JSONObject().put("ok", false).put("net", true).put("error", "Internet bilan aloqa yo‘q")
            }
            main.post { cb(out) }
        }
    }

    private fun post(body: JSONObject): JSONObject {
        val c = URL(FN).openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 15_000
            c.readTimeout = 20_000
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            c.setRequestProperty("apikey", KEY)
            c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            val text = (if (code >= 400) c.errorStream else c.inputStream)?.bufferedReader()?.use { it.readText() } ?: ""
            return try { JSONObject(text) } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", "Server javobi noto‘g‘ri ($code)")
            }.put("status", code)
        } finally {
            c.disconnect()
        }
    }
}
