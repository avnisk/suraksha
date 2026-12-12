package com.suraksha.app.p4

private val E164_REGEX = Regex("^\\+[1-9]\\d{6,14}$")

fun isValidE164Phone(phone: String): Boolean = E164_REGEX.matches(phone.trim())

fun parseCoordinate(latText: String, lonText: String): Pair<Double, Double>? {
    val lat = latText.trim().toDoubleOrNull() ?: return null
    val lon = lonText.trim().toDoubleOrNull() ?: return null
    if (lat !in -90.0..90.0 || lon !in -180.0..180.0) return null
    return lat to lon
}
