package com.suraksha.app.p4

import android.content.Context

/**
 * Stores the user's access token and phone in app-private SharedPreferences.
 * Production builds should use EncryptedSharedPreferences / Android Keystore.
 */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("suraksha_p4_session", Context.MODE_PRIVATE)

    fun save(token: String, phone: String) {
        prefs.edit()
            .putString(KEY_TOKEN, token)
            .putString(KEY_PHONE, phone)
            .apply()
    }

    fun token(): String? = prefs.getString(KEY_TOKEN, null)

    fun phone(): String? = prefs.getString(KEY_PHONE, null)

    fun isLoggedIn(): Boolean = !token().isNullOrBlank()

    fun clear() {
        prefs.edit().remove(KEY_TOKEN).remove(KEY_PHONE).apply()
    }

    companion object {
        private const val KEY_TOKEN = "access_token"
        private const val KEY_PHONE = "phone"
    }
}
