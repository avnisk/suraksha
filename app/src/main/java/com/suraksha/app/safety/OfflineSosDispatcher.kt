package com.suraksha.app.safety

/** Builds an SMS fallback using the locally cached fix and queues one message per contact. */
class OfflineSosDispatcher(private val cache: OfflineLocationCache, private val queue: OfflineAlertQueue) {
    fun dispatch(contactPhones: List<String>, userLabel: String = "Suraksha user"): List<OfflineAlertQueue.Alert> {
        val fix = cache.lastKnown() ?: return emptyList()
        val message = "$userLabel needs help. Last known location: ${fix.latitude}, ${fix.longitude}. " +
            "Map: ${fix.mapsUrl()}. Location time: ${java.text.DateFormat.getDateTimeInstance().format(java.util.Date(fix.timestamp))}"
        contactPhones.filter { it.isNotBlank() }.forEach { queue.enqueue(it, message) }
        return queue.retryDue()
    }
}
