package com.suraksha.app.p4

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.suraksha.app.safety.OfflineLocationCache
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.roundToInt

private fun segmentColor(colour: String): Color = when (colour.lowercase()) {
    "red" -> Color(0xFFD92D20)
    "green" -> Color(0xFF067647)
    else -> Color(0xFFD97706)
}

private fun scoreColor(score: Int): Color = when {
    score < 40 -> Color(0xFFD92D20)
    score < 70 -> Color(0xFFD97706)
    else -> Color(0xFF067647)
}

@Composable
fun RouteScreen(
    apiClient: ApiClient,
    sessionStore: SessionStore,
    onRequireLogin: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val cachedLocation = remember { OfflineLocationCache(context).lastKnown() }

    var originLat by remember { mutableStateOf(cachedLocation?.latitude?.toString() ?: "12.9716") }
    var originLon by remember { mutableStateOf(cachedLocation?.longitude?.toString() ?: "77.5946") }
    var destLat by remember { mutableStateOf("12.9816") }
    var destLon by remember { mutableStateOf("77.6046") }
    var isLoading by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var result by remember { mutableStateOf<RouteSuggestResponse?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "Safe Route Alternatives",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold
            )
            Button(
                onClick = {
                    val dialIntent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:112"))
                    context.startActivity(dialIntent)
                },
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD32F2F))
            ) {
                Text("Call 112", color = Color.White, fontWeight = FontWeight.Bold)
            }
        }

        if (!sessionStore.isLoggedIn()) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Log in first", fontWeight = FontWeight.SemiBold)
                    Text(
                        "Sign in with OTP to fetch personalized route safety alternatives.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.Gray
                    )
                    Button(onClick = onRequireLogin, modifier = Modifier.fillMaxWidth()) {
                        Text("Go to Login")
                    }
                }
            }
            return@Column
        }

        Text("Origin", fontWeight = FontWeight.SemiBold)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = originLat,
                onValueChange = { originLat = it },
                label = { Text("Origin Lat") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
                enabled = !isLoading
            )
            OutlinedTextField(
                value = originLon,
                onValueChange = { originLon = it },
                label = { Text("Origin Lon") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
                enabled = !isLoading
            )
        }

        Text("Destination", fontWeight = FontWeight.SemiBold)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = destLat,
                onValueChange = { destLat = it },
                label = { Text("Dest Lat") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
                enabled = !isLoading
            )
            OutlinedTextField(
                value = destLon,
                onValueChange = { destLon = it },
                label = { Text("Dest Lon") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
                enabled = !isLoading
            )
        }

        Button(
            onClick = {
                val orig = parseCoordinate(originLat, originLon)
                val dest = parseCoordinate(destLat, destLon)
                if (orig == null || dest == null) {
                    errorMessage = "Enter valid origin and destination coordinates."
                    return@Button
                }
                val token = sessionStore.token()
                if (token.isNullOrBlank()) {
                    onRequireLogin()
                    return@Button
                }
                errorMessage = null
                isLoading = true
                scope.launch {
                    when (
                        val res = apiClient.suggestRoutes(
                            bearerToken = token,
                            origin = LatLon(orig.first, orig.second),
                            destination = LatLon(dest.first, dest.second)
                        )
                    ) {
                        is ApiResult.Success -> result = res.data
                        is ApiResult.HttpError -> {
                            if (res.code == 401) {
                                sessionStore.clear()
                                onRequireLogin()
                            } else {
                                errorMessage = res.message
                            }
                        }
                        is ApiResult.NetworkError -> errorMessage = res.message
                    }
                    isLoading = false
                }
            },
            enabled = !isLoading,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0F5F7A))
        ) {
            Text(if (isLoading) "Finding routes..." else "Find routes")
        }

        if (isLoading) {
            CircularProgressIndicator()
        }

        if (errorMessage != null) {
            Text(errorMessage!!, color = MaterialTheme.colorScheme.error)
        }

        result?.let { data ->
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = data.disclaimer,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.SemiBold,
                        color = Color(0xFFB54708)
                    )
                    if (data.advisoryOnly) {
                        Text(
                            text = "Advisory only · Time bucket: ${data.timeBucket} · ${data.confidence}",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color.Gray
                        )
                    }
                    if (data.syntheticData) {
                        AssistChip(
                            onClick = {},
                            label = { Text("Synthetic data (${data.provider})") }
                        )
                    }
                    if (data.note != null) {
                        Text(data.note, style = MaterialTheme.typography.bodySmall, color = Color.Gray)
                    }
                    if (data.warning != null) {
                        Text(data.warning, style = MaterialTheme.typography.bodySmall, color = Color(0xFFB54708))
                    }
                }
            }

            if (data.routes.isEmpty()) {
                Text("No routes returned for these coordinates.", color = Color.Gray)
            } else {
                data.routes.forEach { route ->
                    RouteCard(route)
                }
            }
        }
    }
}

@Composable
private fun RouteCard(route: RouteOption) {
    val etaMin = max(1, (route.durationSec / 60.0).roundToInt())
    val distKm = String.format("%.2f km", route.distanceM / 1000.0)

    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "${route.label} · $etaMin min · $distKm",
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Score ${route.score}/100",
                    fontWeight = FontWeight.Bold,
                    color = scoreColor(route.score)
                )
            }

            RouteSegmentCanvas(route.segments)

            Text(route.explanation, style = MaterialTheme.typography.bodyMedium)

            if (route.topFactors.isNotEmpty()) {
                val factorSummary = route.topFactors.take(3).joinToString(" · ") {
                    val sign = if (it.contribution >= 0) "+" else ""
                    "${it.feature}: $sign${it.contribution}"
                }
                Text(
                    text = "Top factors: $factorSummary",
                    style = MaterialTheme.typography.labelSmall,
                    color = Color.Gray
                )
            }
        }
    }
}

@Composable
private fun RouteSegmentCanvas(segments: List<RouteSegment>) {
    if (segments.isEmpty()) return

    Canvas(
        modifier = Modifier
            .fillMaxWidth()
            .height(110.dp)
    ) {
        val points = segments.flatMap { listOf(it.from, it.to) }
        val minLat = points.minOf { it.lat }
        val maxLat = points.maxOf { it.lat }
        val minLon = points.minOf { it.lon }
        val maxLon = points.maxOf { it.lon }
        val latSpan = (maxLat - minLat).takeIf { it > 1e-6 } ?: 1e-4
        val lonSpan = (maxLon - minLon).takeIf { it > 1e-6 } ?: 1e-4
        val pad = 16f
        val w = size.width - pad * 2
        val h = size.height - pad * 2

        fun toOffset(pt: LatLon): Offset {
            val x = pad + ((pt.lon - minLon) / lonSpan).toFloat() * w
            val y = pad + (1f - ((pt.lat - minLat) / latSpan).toFloat()) * h
            return Offset(x, y)
        }

        segments.forEach { seg ->
            drawLine(
                color = segmentColor(seg.colour),
                start = toOffset(seg.from),
                end = toOffset(seg.to),
                strokeWidth = 10f,
                cap = StrokeCap.Round
            )
        }
    }
}
