package com.suraksha.app


import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.suraksha.app.p4.ApiClient
import com.suraksha.app.p4.HotspotScreen
import com.suraksha.app.p4.LoginScreen
import com.suraksha.app.p4.ReportScreen
import com.suraksha.app.p4.RouteScreen
import com.suraksha.app.p4.SessionStore

private enum class P4Destination(val label: String) {
    SOS("SOS"),
    REPORT("Report"),
    ROUTES("Routes"),
    HOTSPOTS("Hotspots"),
    LOGIN("Login")
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            MaterialTheme {
                val apiClient = remember { ApiClient(BuildConfig.API_BASE_URL) }
                val sessionStore = remember { SessionStore(applicationContext) }
                var currentTab by remember { mutableStateOf(P4Destination.SOS) }

                Scaffold(
                    bottomBar = {
                        NavigationBar {
                            P4Destination.entries.forEach { dest ->
                                NavigationBarItem(
                                    selected = currentTab == dest,
                                    onClick = { currentTab = dest },
                                    icon = { Text(dest.label.take(1), fontWeight = FontWeight.Bold) },
                                    label = { Text(dest.label, fontSize = 11.sp, maxLines = 1) }
                                )
                            }
                        }
                    }
                ) { innerPadding ->
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(innerPadding)
                    ) {
                        when (currentTab) {
                            P4Destination.SOS -> SafetyHomeScreen()
                            P4Destination.REPORT -> ReportScreen(apiClient = apiClient)
                            P4Destination.ROUTES -> RouteScreen(
                                apiClient = apiClient,
                                sessionStore = sessionStore,
                                onRequireLogin = { currentTab = P4Destination.LOGIN }
                            )
                            P4Destination.HOTSPOTS -> HotspotScreen(apiClient = apiClient)
                            P4Destination.LOGIN -> LoginScreen(
                                apiClient = apiClient,
                                sessionStore = sessionStore,
                                onLoginSuccess = { currentTab = P4Destination.ROUTES }
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SafetyHomeScreen() {

    var emergencyActive by remember {
        mutableStateOf(false)
    }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFFF8F7FA)
    ) {

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {

            Spacer(modifier = Modifier.height(30.dp))

            Text(
                text = "SafeHer",
                fontSize = 30.sp,
                fontWeight = FontWeight.Bold,
                color = Color(0xFF8E244D)
            )

            Text(
                text = "Your personal safety companion",
                fontSize = 14.sp,
                color = Color.Gray
            )

            Spacer(modifier = Modifier.height(55.dp))

            Text(
                text = if (emergencyActive)
                    "Emergency Mode Activated"
                else
                    "Are you feeling unsafe?",
                fontSize = 19.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(35.dp))

            Button(
                onClick = {
                    emergencyActive = true
                },
                modifier = Modifier.size(190.dp),
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(0xFFD32F2F)
                )
            ) {

                Text(
                    text = if (emergencyActive)
                        "SOS ACTIVE"
                    else
                        "SOS",
                    fontSize = 30.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White
                )
            }

            Spacer(modifier = Modifier.height(20.dp))

            Text(
                text = if (emergencyActive)
                    "Emergency mode is active in this prototype."
                else
                    "Press SOS to activate emergency mode.",
                fontSize = 13.sp,
                color = Color.Gray,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(35.dp))

            if (emergencyActive) {

                Button(
                    onClick = {
                        emergencyActive = false
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color.DarkGray
                    )
                ) {
                    Text("Cancel Emergency")
                }
            }

            Spacer(modifier = Modifier.weight(1f))

            HorizontalDivider()

            Spacer(modifier = Modifier.height(20.dp))

            Text(
                text = "Emergency Services: 112",
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp
            )

            Text(
                text = "Stay safe. Help is just one step away.",
                fontSize = 12.sp,
                color = Color.Gray
            )
        }
    }
}
