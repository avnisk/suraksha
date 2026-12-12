package com.suraksha.app.p4

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@Composable
fun HotspotScreen(apiClient: ApiClient) {
    val scope = rememberCoroutineScope()
    var isLoading by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var collection by remember { mutableStateOf<HotspotCollection?>(null) }

    fun load() {
        isLoading = true
        errorMessage = null
        scope.launch {
            when (val res = apiClient.getHotspots()) {
                is ApiResult.Success -> collection = res.data
                is ApiResult.HttpError -> errorMessage = res.message
                is ApiResult.NetworkError -> errorMessage = res.message
            }
            isLoading = false
        }
    }

    LaunchedEffect(Unit) {
        load()
    }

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
                text = "Community Hotspots",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold
            )
            Button(onClick = { load() }, enabled = !isLoading) {
                Text("Refresh")
            }
        }

        if (isLoading) {
            CircularProgressIndicator()
        }

        if (errorMessage != null) {
            Text(errorMessage!!, color = MaterialTheme.colorScheme.error)
        }

        collection?.let { data ->
            Card(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = data.disclaimer,
                    modifier = Modifier.padding(12.dp),
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFFB54708)
                )
            }

            if (data.features.isEmpty()) {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = "No hotspots yet (needs at least 2 approved reports in an area)",
                        modifier = Modifier.padding(16.dp),
                        color = Color.Gray
                    )
                }
            } else {
                Card(modifier = Modifier.fillMaxWidth()) {
                    HotspotScatterCanvas(data.features)
                }

                data.features.forEach { cell ->
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column {
                                Text(
                                    text = "Cell ${cell.geohash} · ${cell.topCategory ?: "MIXED"}",
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = "${cell.count} approved reports",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Color.Gray
                                )
                            }
                            Text(
                                text = "Intensity ${String.format("%.2f", cell.intensity)}",
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFFD92D20)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HotspotScatterCanvas(features: List<HotspotFeature>) {
    Canvas(
        modifier = Modifier
            .fillMaxWidth()
            .height(200.dp)
            .padding(12.dp)
    ) {
        val minLat = features.minOf { it.lat }
        val maxLat = features.maxOf { it.lat }
        val minLon = features.minOf { it.lon }
        val maxLon = features.maxOf { it.lon }
        val latSpan = (maxLat - minLat).takeIf { it > 1e-6 } ?: 0.01
        val lonSpan = (maxLon - minLon).takeIf { it > 1e-6 } ?: 0.01
        val pad = 28f
        val w = size.width - pad * 2
        val h = size.height - pad * 2

        features.forEach { f ->
            val x = if (features.size == 1) size.width / 2f else pad + ((f.lon - minLon) / lonSpan).toFloat() * w
            val y = if (features.size == 1) size.height / 2f else pad + (1f - ((f.lat - minLat) / latSpan).toFloat()) * h
            val intensity = f.intensity.coerceIn(0.0, 1.0).toFloat()
            val radius = 12f + intensity * 26f
            val color = Color(
                red = 0.85f,
                green = 0.25f * (1f - intensity),
                blue = 0.15f,
                alpha = 0.35f + intensity * 0.45f
            )
            drawCircle(color = color, radius = radius, center = Offset(x, y))
        }
    }
}
