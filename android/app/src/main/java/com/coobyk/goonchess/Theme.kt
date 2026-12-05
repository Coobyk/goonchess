package com.coobyk.goonchess

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val LightColors = lightColorScheme(
    primary = Color(0xFFFF9000),
    onPrimary = Color(0xFF000000),
    secondary = Color(0xFF8A6330),
    secondaryContainer = Color(0xFFEAD9B8),
    onSecondaryContainer = Color(0xFF18130A),
    tertiary = Color(0xFF6D4F21),
    background = Color(0xFFF6EDDA),
    onBackground = Color(0xFF18130A),
    surface = Color(0xFFFFF8E7),
    onSurface = Color(0xFF18130A),
    surfaceVariant = Color(0xFFEADFCA),
    onSurfaceVariant = Color(0xFF665238),
    surfaceContainer = Color(0xFFF3E7CF),
    surfaceContainerHigh = Color(0xFFEAD9B8),
    outline = Color(0xFF6B5537),
    outlineVariant = Color(0xFFBCA982),
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFFFB35C),
    onPrimary = Color(0xFF2B1600),
    secondary = Color(0xFFE4C58F),
    secondaryContainer = Color(0xFF4B3518),
    onSecondaryContainer = Color(0xFFFFF4DC),
    tertiary = Color(0xFFA8D0B7),
    background = Color(0xFF181109),
    onBackground = Color(0xFFFFF4DC),
    surface = Color(0xFF261C10),
    onSurface = Color(0xFFFFF4DC),
    surfaceVariant = Color(0xFF4A3A26),
    onSurfaceVariant = Color(0xFFD8C29D),
    surfaceContainer = Color(0xFF21170D),
    surfaceContainerHigh = Color(0xFF332414),
    outline = Color(0xFFA58A62),
    outlineVariant = Color(0xFF5E492D),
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
    val colors = if (isSystemInDarkTheme()) DarkColors else LightColors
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
