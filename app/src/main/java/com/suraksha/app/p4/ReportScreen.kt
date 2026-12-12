package com.suraksha.app.p4

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.suraksha.app.safety.OfflineLocationCache
import kotlinx.coroutines.launch

private data class ReportCategoryOption(val apiValue: String, val label: String)

private val REPORT_CATEGORIES = listOf(
    ReportCategoryOption("HARASSMENT", "Harassment"),
    ReportCategoryOption("POOR_LIGHTING", "Poor Lighting"),
    ReportCategoryOption("ISOLATED_AREA", "Isolated Area"),
    ReportCategoryOption("STALKING", "Stalking"),
    ReportCategoryOption("OTHER", "Other")
)

@Composable
fun ReportScreen(apiClient: ApiClient) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val cachedLocation = remember { OfflineLocationCache(context).lastKnown() }

    var selectedCategory by remember { mutableStateOf(REPORT_CATEGORIES.first().apiValue) }
    var latText by remember { mutableStateOf(cachedLocation?.latitude?.toString() ?: "") }
    var lonText by remember { mutableStateOf(cachedLocation?.longitude?.toString() ?: "") }
    var description by remember { mutableStateOf("") }
    var isSubmitting by remember { mutableStateOf(false) }
    var successMessage by remember { mutableStateOf<String?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "Report Unsafe Area",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold
        )

        Card(modifier = Modifier.fillMaxWidth()) {
            Text(
                text = "Reports are anonymous. No user ID, phone number, or device identifier is sent or stored.",
                modifier = Modifier.padding(12.dp),
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFF0F5F7A),
                fontWeight = FontWeight.Medium
            )
        }

        Text("Category", fontWeight = FontWeight.SemiBold)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            REPORT_CATEGORIES.forEach { cat ->
                FilterChip(
                    selected = selectedCategory == cat.apiValue,
                    onClick = { selectedCategory = cat.apiValue },
                    label = { Text(cat.label) }
                )
            }
        }

        Text(
            text = if (cachedLocation != null) {
                "Location (pre-filled from last known fix; editable)"
            } else {
                "Location (enter coordinates)"
            },
            fontWeight = FontWeight.SemiBold
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = latText,
                onValueChange = { latText = it },
                label = { Text("Latitude") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
                enabled = !isSubmitting
            )
            OutlinedTextField(
                value = lonText,
                onValueChange = { lonText = it },
                label = { Text("Longitude") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
                enabled = !isSubmitting
            )
        }

        OutlinedTextField(
            value = description,
            onValueChange = { if (it.length <= 500) description = it },
            label = { Text("Description (optional)") },
            supportingText = { Text("${description.length}/500") },
            minLines = 3,
            maxLines = 5,
            modifier = Modifier.fillMaxWidth(),
            enabled = !isSubmitting
        )

        Button(
            onClick = {
                val coords = parseCoordinate(latText, lonText)
                if (coords == null) {
                    errorMessage = "Enter valid latitude (-90..90) and longitude (-180..180)."
                    successMessage = null
                    return@Button
                }
                errorMessage = null
                successMessage = null
                isSubmitting = true
                scope.launch {
                    when (
                        val res = apiClient.submitReport(
                            category = selectedCategory,
                            lat = coords.first,
                            lon = coords.second,
                            description = description.ifBlank { null }
                        )
                    ) {
                        is ApiResult.Success -> {
                            successMessage = "Report received anonymously and queued for moderation"
                            description = ""
                            if (cachedLocation == null) {
                                latText = ""
                                lonText = ""
                            }
                        }
                        is ApiResult.HttpError -> errorMessage = res.message
                        is ApiResult.NetworkError -> errorMessage = res.message
                    }
                    isSubmitting = false
                }
            },
            enabled = !isSubmitting,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0F5F7A))
        ) {
            Text(if (isSubmitting) "Submitting..." else "Submit Anonymous Report")
        }

        if (isSubmitting) {
            CircularProgressIndicator()
        }

        if (successMessage != null) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = successMessage!!,
                    modifier = Modifier.padding(12.dp),
                    color = Color(0xFF067647),
                    fontWeight = FontWeight.SemiBold
                )
            }
        }

        if (errorMessage != null) {
            Text(
                text = errorMessage!!,
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium
            )
        }
    }
}
