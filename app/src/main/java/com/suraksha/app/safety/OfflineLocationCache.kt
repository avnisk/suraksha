package com.suraksha.app.safety

import android.content.Context
import android.location.Location

/** Stores only the most recent fix locally for offline SOS fallback. */
class OfflineLocationCache(context: Context) {
    private val prefs = context.getSharedPreferences("suraksha_last_location", Context.MODE_PRIVATE)
    fun save(location: Location) {
        prefs.edit().putString("lat", location.latitude.toString())
            .putString("lon", location.longitude.toString()).putLong("time", location.time)
            .putFloat("accuracy", location.accuracy).apply()
    }
    fun lastKnown(): CachedLocation? {
        val lat = prefs.getString("lat", null)?.toDoubleOrNull() ?: return null
        val lon = prefs.getString("lon", null)?.toDoubleOrNull() ?: return null
        return CachedLocation(lat, lon, prefs.getLong("time", 0L), prefs.getFloat("accuracy", 0f))
    }
}
data class CachedLocation(val latitude: Double, val longitude: Double, val timestamp: Long, val accuracyMeters: Float) {
    fun mapsUrl() = "https://maps.google.com/?q=$latitude,$longitude"
}
