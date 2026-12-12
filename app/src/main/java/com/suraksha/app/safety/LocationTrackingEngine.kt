package com.suraksha.app.safety

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper

/** Additive GPS engine. Call only after runtime ACCESS_FINE_LOCATION permission is granted. */
class LocationTrackingEngine(context: Context) {
    private val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    private var listener: LocationListener? = null

    @SuppressLint("MissingPermission")
    fun start(sosActive: Boolean, onLocation: (Location) -> Unit) {
        stop()
        val intervalMs = if (sosActive) 5_000L else 30_000L
        val minDistanceM = if (sosActive) 0f else 10f
        val callback = object : LocationListener {
            override fun onLocationChanged(location: Location) = onLocation(location)
            @Deprecated("Deprecated by Android") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
            override fun onProviderEnabled(provider: String) = Unit
            override fun onProviderDisabled(provider: String) = Unit
        }
        listener = callback
        val provider = when {
            manager.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
            manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            else -> return
        }
        manager.requestLocationUpdates(provider, intervalMs, minDistanceM, callback, Looper.getMainLooper())
    }

    fun stop() {
        listener?.let { manager.removeUpdates(it) }
        listener = null
    }
}
