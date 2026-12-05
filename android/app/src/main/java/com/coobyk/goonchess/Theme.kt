package com.coobyk.goonchess

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

private val LightColors = lightColorScheme(
    primary = Color(0xFF6950A1),
    secondary = Color(0xFF8C6F45),
    tertiary = Color(0xFF4D6A58),
    surface = Color(0xFFFFFBFF),
    surfaceVariant = Color(0xFFE9E2F2),
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFCDBDFF),
    secondary = Color(0xFFE4C58F),
    tertiary = Color(0xFFA8D0B7),
    background = Color(0xFF131119),
    surface = Color(0xFF131119),
    surfaceVariant = Color(0xFF292432),
)

private val ExpressiveShapes = Shapes(
    extraSmall = RoundedCornerShape(10.dp),
    small = RoundedCornerShape(16.dp),
    medium = RoundedCornerShape(24.dp),
    large = RoundedCornerShape(32.dp),
    extraLarge = RoundedCornerShape(40.dp),
)

@Composable
fun GoonchessTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val colors = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val context = LocalContext.current
        if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else {
        if (dark) DarkColors else LightColors
    }
    MaterialTheme(
        colorScheme = colors,
        shapes = ExpressiveShapes,
        content = content,
    )
}

fun parseColor(value: String?, fallback: Color): Color {
    if (value == null) return fallback
    return runCatching { Color(android.graphics.Color.parseColor(value)) }.getOrDefault(fallback)
}

fun pieceGlyph(icon: String, teamIndex: Int, symbol: String): String {
    val white = teamIndex == 0
    return when (icon) {
        "king" -> if (white) "♔" else "♚"
        "queen" -> if (white) "♕" else "♛"
        "rook" -> if (white) "♖" else "♜"
        "bishop" -> if (white) "♗" else "♝"
        "knight" -> if (white) "♘" else "♞"
        "pawn" -> if (white) "♙" else "♟"
        else -> symbol.firstOrNull()?.uppercase() ?: "?"
    }
}

fun terrainColor(terrain: String, light: Color, dark: Color): Color = when (terrain) {
    "wall" -> Color(0xFF40343F)
    "void" -> Color(0xFF17141D)
    "portal" -> Color(0xFF3C7C88)
    "oneway" -> Color(0xFF76683B)
    else -> dark
}
