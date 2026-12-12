package com.suraksha.app.p4

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

sealed class ApiResult<out T> {
    data class Success<T>(val data: T) : ApiResult<T>()
    data class HttpError(val code: Int, val message: String) : ApiResult<Nothing>()
    data class NetworkError(val message: String) : ApiResult<Nothing>()
}

data class LatLon(val lat: Double, val lon: Double)

data class RouteSegment(
    val segmentId: String,
    val from: LatLon,
    val to: LatLon,
    val lengthM: Int,
    val score: Int,
    val colour: String
)

data class TopFactor(val feature: String, val contribution: Int)

data class RouteOption(
    val label: String,
    val durationSec: Int,
    val distanceM: Int,
    val score: Int,
    val polyline: List<LatLon>,
    val segments: List<RouteSegment>,
    val explanation: String,
    val topFactors: List<TopFactor>
)

data class RouteSuggestResponse(
    val routes: List<RouteOption>,
    val timeBucket: String,
    val provider: String,
    val syntheticData: Boolean,
    val advisoryOnly: Boolean,
    val confidence: String,
    val disclaimer: String,
    val emergencyNumber: String,
    val note: String? = null,
    val warning: String? = null
)

data class HotspotFeature(
    val geohash: String,
    val lat: Double,
    val lon: Double,
    val count: Int,
    val riskWeight: Double,
    val topCategory: String?,
    val intensity: Double
)

data class HotspotCollection(
    val disclaimer: String,
    val features: List<HotspotFeature>
)

data class OtpRequestResult(
    val challengeId: String,
    val developmentOtp: String?
)

data class ReportSubmitResult(
    val id: String,
    val status: String,
    val message: String
)

fun mapHttpErrorMessage(code: Int, rawBody: String?): String {
    var serverMsg: String? = null
    var detailsMsg: String? = null
    if (!rawBody.isNullOrBlank()) {
        try {
            val json = JSONObject(rawBody)
            serverMsg = json.optString("error").takeIf { it.isNotBlank() }
            val details = json.optJSONArray("details")
            if (details != null && details.length() > 0) {
                val parts = mutableListOf<String>()
                for (i in 0 until details.length()) {
                    val item = details.optJSONObject(i)
                    val path = item?.optString("path").orEmpty()
                    val msg = item?.optString("message").orEmpty()
                    if (msg.isNotBlank()) {
                        parts.add(if (path.isNotBlank()) "$path: $msg" else msg)
                    }
                }
                if (parts.isNotEmpty()) detailsMsg = parts.joinToString("; ")
            }
        } catch (_: Exception) {
            // Ignore malformed error body
        }
    }

    return when (code) {
        400 -> detailsMsg ?: serverMsg ?: "Invalid input. Please check your entries."
        401 -> serverMsg ?: "Session expired. Please log in again."
        403 -> serverMsg ?: "You do not have permission for this action."
        429 -> "Too many reports, try again later"
        in 500..599 -> "Server error ($code). Please try again later."
        else -> serverMsg ?: "Request failed ($code)."
    }
}

fun buildReportRequestJson(
    category: String,
    lat: Double,
    lon: Double,
    description: String?
): JSONObject {
    val body = JSONObject()
    body.put("category", category)
    body.put("lat", lat)
    body.put("lon", lon)
    val trimmed = description?.trim()
    if (!trimmed.isNullOrEmpty()) {
        body.put("description", trimmed)
    }
    return body
}

fun buildReportHeaders(): Map<String, String> = mapOf(
    "Content-Type" to "application/json",
    "Accept" to "application/json"
)

fun parseRoutesResponse(rawJson: String): RouteSuggestResponse {
    val root = JSONObject(rawJson)
    val routesArr = root.optJSONArray("routes") ?: JSONArray()
    val routes = mutableListOf<RouteOption>()

    for (i in 0 until routesArr.length()) {
        val r = routesArr.getJSONObject(i)
        val polyArr = r.optJSONArray("polyline") ?: JSONArray()
        val polyline = mutableListOf<LatLon>()
        for (j in 0 until polyArr.length()) {
            val p = polyArr.getJSONObject(j)
            polyline.add(LatLon(p.getDouble("lat"), p.getDouble("lon")))
        }

        val segArr = r.optJSONArray("segments") ?: JSONArray()
        val segments = mutableListOf<RouteSegment>()
        for (j in 0 until segArr.length()) {
            val s = segArr.getJSONObject(j)
            val fromObj = s.getJSONObject("from")
            val toObj = s.getJSONObject("to")
            segments.add(
                RouteSegment(
                    segmentId = s.optString("segmentId"),
                    from = LatLon(fromObj.getDouble("lat"), fromObj.getDouble("lon")),
                    to = LatLon(toObj.getDouble("lat"), toObj.getDouble("lon")),
                    lengthM = s.optInt("lengthM"),
                    score = s.optInt("score"),
                    colour = s.optString("colour", "amber")
                )
            )
        }

        val factorsArr = r.optJSONArray("topFactors") ?: JSONArray()
        val factors = mutableListOf<TopFactor>()
        for (j in 0 until factorsArr.length()) {
            val f = factorsArr.getJSONObject(j)
            factors.add(TopFactor(f.optString("feature"), f.optInt("contribution")))
        }

        routes.add(
            RouteOption(
                label = r.optString("label"),
                durationSec = r.optInt("durationSec"),
                distanceM = r.optInt("distanceM"),
                score = r.optInt("score"),
                polyline = polyline,
                segments = segments,
                explanation = r.optString("explanation"),
                topFactors = factors
            )
        )
    }

    return RouteSuggestResponse(
        routes = routes,
        timeBucket = root.optString("timeBucket", "day"),
        provider = root.optString("provider", "stub"),
        syntheticData = root.optBoolean("syntheticData", false),
        advisoryOnly = root.optBoolean("advisoryOnly", true),
        confidence = root.optString("confidence", ""),
        disclaimer = root.optString("disclaimer", "Advisory only. Always keep 112 available."),
        emergencyNumber = root.optString("emergencyNumber", "112"),
        note = root.optString("note").takeIf { it.isNotBlank() && it != "null" },
        warning = root.optString("warning").takeIf { it.isNotBlank() && it != "null" }
    )
}

fun parseHotspotsGeoJson(rawJson: String): HotspotCollection {
    val root = JSONObject(rawJson)
    val disclaimer = root.optString(
        "disclaimer",
        "Aggregated advisory hotspot layer; no raw personal details."
    )
    val featuresArr = root.optJSONArray("features") ?: JSONArray()
    val features = mutableListOf<HotspotFeature>()

    for (i in 0 until featuresArr.length()) {
        val f = featuresArr.getJSONObject(i)
        val coords = f.getJSONObject("geometry").getJSONArray("coordinates")
        // GeoJSON coordinates are [lon, lat]
        val lon = coords.getDouble(0)
        val lat = coords.getDouble(1)
        val props = f.getJSONObject("properties")
        features.add(
            HotspotFeature(
                geohash = props.optString("geohash"),
                lat = lat,
                lon = lon,
                count = props.optInt("count"),
                riskWeight = props.optDouble("riskWeight", 0.0),
                topCategory = props.optString("topCategory").takeIf { it.isNotBlank() && it != "null" },
                intensity = props.optDouble("intensity", 0.0)
            )
        )
    }

    return HotspotCollection(disclaimer = disclaimer, features = features)
}

class ApiClient(private val baseUrl: String) {

    suspend fun requestOtp(phone: String): ApiResult<OtpRequestResult> {
        val body = JSONObject().put("phone", phone.trim())
        return when (val res = execute("POST", "/api/auth/otp/request", body, bearerToken = null)) {
            is ApiResult.Success -> {
                val json = JSONObject(res.data)
                val devOtp = json.optString("developmentOtp").takeIf { it.isNotBlank() }
                    ?: json.optString("otp").takeIf { it.isNotBlank() }
                ApiResult.Success(OtpRequestResult(json.getString("challengeId"), devOtp))
            }
            is ApiResult.HttpError -> res
            is ApiResult.NetworkError -> res
        }
    }

    suspend fun verifyOtp(phone: String, challengeId: String, code: String): ApiResult<String> {
        val body = JSONObject()
            .put("phone", phone.trim())
            .put("challengeId", challengeId)
            .put("code", code.trim())
        return when (val res = execute("POST", "/api/auth/otp/verify", body, bearerToken = null)) {
            is ApiResult.Success -> ApiResult.Success(JSONObject(res.data).getString("accessToken"))
            is ApiResult.HttpError -> res
            is ApiResult.NetworkError -> res
        }
    }

    /**
     * Anonymous report submission: NEVER sends an Authorization header.
     */
    suspend fun submitReport(
        category: String,
        lat: Double,
        lon: Double,
        description: String?
    ): ApiResult<ReportSubmitResult> {
        val body = buildReportRequestJson(category, lat, lon, description)
        return when (val res = execute("POST", "/api/reports", body, bearerToken = null)) {
            is ApiResult.Success -> {
                val json = JSONObject(res.data)
                val report = json.getJSONObject("report")
                ApiResult.Success(
                    ReportSubmitResult(
                        id = report.optString("id"),
                        status = report.optString("status", "PENDING"),
                        message = json.optString(
                            "message",
                            "Report received anonymously and queued for moderation"
                        )
                    )
                )
            }
            is ApiResult.HttpError -> res
            is ApiResult.NetworkError -> res
        }
    }

    suspend fun getHotspots(): ApiResult<HotspotCollection> {
        return when (val res = execute("GET", "/api/hotspots", null, bearerToken = null)) {
            is ApiResult.Success -> ApiResult.Success(parseHotspotsGeoJson(res.data))
            is ApiResult.HttpError -> res
            is ApiResult.NetworkError -> res
        }
    }

    suspend fun suggestRoutes(
        bearerToken: String,
        origin: LatLon,
        destination: LatLon
    ): ApiResult<RouteSuggestResponse> {
        val body = JSONObject()
            .put("origin", JSONObject().put("lat", origin.lat).put("lon", origin.lon))
            .put("destination", JSONObject().put("lat", destination.lat).put("lon", destination.lon))
        return when (val res = execute("POST", "/api/routes/suggest", body, bearerToken = bearerToken)) {
            is ApiResult.Success -> ApiResult.Success(parseRoutesResponse(res.data))
            is ApiResult.HttpError -> res
            is ApiResult.NetworkError -> res
        }
    }

    private suspend fun execute(
        method: String,
        path: String,
        body: JSONObject?,
        bearerToken: String?
    ): ApiResult<String> = withContext(Dispatchers.IO) {
        var conn: HttpURLConnection? = null
        try {
            val cleanBase = baseUrl.trimEnd('/')
            conn = (URL("$cleanBase$path").openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 10_000
                readTimeout = 10_000
                setRequestProperty("Accept", "application/json")
                if (bearerToken != null) {
                    setRequestProperty("Authorization", "Bearer $bearerToken")
                }
                if (body != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                }
            }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (code in 200..299) {
                ApiResult.Success(text)
            } else {
                ApiResult.HttpError(code, mapHttpErrorMessage(code, text))
            }
        } catch (e: IOException) {
            ApiResult.NetworkError("Network error: check connection or backend URL (${e.javaClass.simpleName})")
        } catch (e: Exception) {
            ApiResult.NetworkError("Unexpected error (${e.javaClass.simpleName})")
        } finally {
            conn?.disconnect()
        }
    }
}
