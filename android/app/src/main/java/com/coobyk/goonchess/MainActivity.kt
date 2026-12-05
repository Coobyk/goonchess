package com.coobyk.goonchess

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        warmPieceCache(applicationContext)
        setContent {
            val model: GameViewModel = viewModel()
            val ui by model.ui.collectAsState()
            val systemDark = isSystemInDarkTheme()
            val darkTheme = when (ui.themeMode) {
                1 -> false
                2 -> true
                else -> systemDark
            }
            GoonchessTheme(darkTheme = darkTheme) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    GoonchessApp(model)
                }
            }
        }
    }
}
