package com.suraksha.app.safety

import android.content.Context
import android.telephony.SmsManager
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import kotlin.math.min

/** Persistent, additive offline SMS queue. Use only after explicit SMS permission/consent. */
class OfflineAlertQueue(context: Context) {
    private val prefs = context.getSharedPreferences("suraksha_offline_queue", Context.MODE_PRIVATE)
    private val key = "items"

    data class Alert(val id: String, val phone: String, val message: String, val status: String,
                     val attempts: Int, val nextAttemptAt: Long, val lastError: String?)

    @Synchronized fun enqueue(phone: String, message: String): Alert {
        require(phone.isNotBlank() && message.isNotBlank())
        val alert = Alert(UUID.randomUUID().toString(), phone, message, "queued", 0, 0L, null)
        val all = read().toMutableList(); all.add(alert); write(all)
        return alert
    }

    /** Invoke on connectivity restoration and periodically while online. */
    @Synchronized fun retryDue(now: Long = System.currentTimeMillis()): List<Alert> {
        val updated = read().map { item ->
            if (item.status in setOf("sent", "delivered") || item.nextAttemptAt > now) item
            else {
                try {
                    SmsManager.getDefault().sendTextMessage(item.phone, null, item.message, null, null)
                    item.copy(status = "sent", attempts = item.attempts + 1, nextAttemptAt = 0L, lastError = null)
                } catch (error: Exception) {
                    val attempts = item.attempts + 1
                    val delay = min(6 * 60 * 60_000L, 5_000L * (1L shl min(attempts, 10)))
                    item.copy(status = if (attempts >= 8) "failed" else "queued", attempts = attempts,
                        nextAttemptAt = now + delay, lastError = error.message ?: "SMS dispatch failed")
                }
            }
        }
        write(updated)
        return updated
    }

    @Synchronized fun markDelivered(id: String) = write(read().map { if (it.id == id) it.copy(status = "delivered") else it })
    @Synchronized fun statuses(): List<Alert> = read()

    private fun read(): List<Alert> {
        val array = JSONArray(prefs.getString(key, "[]"))
        return (0 until array.length()).map { i ->
            val o = array.getJSONObject(i)
            Alert(o.getString("id"), o.getString("phone"), o.getString("message"), o.getString("status"),
                o.getInt("attempts"), o.getLong("nextAttemptAt"), o.optString("lastError").ifBlank { null })
        }
    }
    private fun write(items: List<Alert>) {
        val array = JSONArray()
        items.forEach { a -> array.put(JSONObject().put("id", a.id).put("phone", a.phone)
            .put("message", a.message).put("status", a.status).put("attempts", a.attempts)
            .put("nextAttemptAt", a.nextAttemptAt).put("lastError", a.lastError)) }
        prefs.edit().putString(key, array.toString()).apply()
    }
}
