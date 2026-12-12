package com.suraksha.app.p4

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@Composable
fun LoginScreen(
    apiClient: ApiClient,
    sessionStore: SessionStore,
    onLoginSuccess: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var loggedIn by remember { mutableStateOf(sessionStore.isLoggedIn()) }
    var phone by remember { mutableStateOf(sessionStore.phone() ?: "+91") }
    var challengeId by remember { mutableStateOf<String?>(null) }
    var code by remember { mutableStateOf("") }
    var devOtpHint by remember { mutableStateOf<String?>(null) }
    var isLoading by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "Account Sign In",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold
        )
        Text(
            text = "Sign in with OTP to request safe route suggestions. Anonymous reporting does not require login.",
            style = MaterialTheme.typography.bodySmall,
            color = Color.Gray
        )

        if (loggedIn) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Signed in", fontWeight = FontWeight.SemiBold)
                    Text("Phone: ${sessionStore.phone() ?: "Unknown"}", style = MaterialTheme.typography.bodyMedium)
                    OutlinedButton(
                        onClick = {
                            sessionStore.clear()
                            loggedIn = false
                            challengeId = null
                            code = ""
                            devOtpHint = null
                            errorMessage = null
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Log out")
                    }
                }
            }
            return@Column
        }

        OutlinedTextField(
            value = phone,
            onValueChange = { phone = it },
            label = { Text("Phone (E.164, e.g. +919876543210)") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            modifier = Modifier.fillMaxWidth(),
            enabled = !isLoading
        )

        Button(
            onClick = {
                if (!isValidE164Phone(phone)) {
                    errorMessage = "Enter a valid E.164 phone number starting with +"
                    return@Button
                }
                errorMessage = null
                devOtpHint = null
                isLoading = true
                scope.launch {
                    when (val res = apiClient.requestOtp(phone)) {
                        is ApiResult.Success -> {
                            challengeId = res.data.challengeId
                            devOtpHint = res.data.developmentOtp
                        }
                        is ApiResult.HttpError -> errorMessage = res.message
                        is ApiResult.NetworkError -> errorMessage = res.message
                    }
                    isLoading = false
                }
            },
            enabled = !isLoading,
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Send OTP")
        }

        if (devOtpHint != null) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = "Dev OTP hint: $devOtpHint",
                    modifier = Modifier.padding(12.dp),
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.Medium
                )
            }
        }

        if (challengeId != null) {
            Spacer(modifier = Modifier.height(4.dp))
            OutlinedTextField(
                value = code,
                onValueChange = { if (it.length <= 6) code = it },
                label = { Text("6-digit OTP") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.fillMaxWidth(),
                enabled = !isLoading
            )

            Button(
                onClick = {
                    val cid = challengeId ?: return@Button
                    if (code.trim().length != 6) {
                        errorMessage = "Enter the 6-digit OTP code"
                        return@Button
                    }
                    errorMessage = null
                    isLoading = true
                    scope.launch {
                        when (val res = apiClient.verifyOtp(phone, cid, code)) {
                            is ApiResult.Success -> {
                                sessionStore.save(res.data, phone.trim())
                                loggedIn = true
                                code = ""
                                devOtpHint = null
                                onLoginSuccess()
                            }
                            is ApiResult.HttpError -> errorMessage = res.message
                            is ApiResult.NetworkError -> errorMessage = res.message
                        }
                        isLoading = false
                    }
                },
                enabled = !isLoading,
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0F5F7A))
            ) {
                Text("Verify")
            }
        }

        if (isLoading) {
            CircularProgressIndicator()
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
