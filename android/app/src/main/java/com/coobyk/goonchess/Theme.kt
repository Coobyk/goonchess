package com.coobyk.goonchess

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.material3.Typography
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
    primary = Color(0xFFFF9000),
    onPrimary = Color(0xFF000000),
    secondary = Color(0xFFE4C58F),
    secondaryContainer = Color(0xFF261C10),
    onSecondaryContainer = Color(0xFFFFF4DC),
    tertiary = Color(0xFFA8D0B7),
    background = Color(0xFF060504),
    onBackground = Color(0xFFFFF4DC),
    surface = Color(0xFF17110A),
    onSurface = Color(0xFFFFF4DC),
    surfaceVariant = Color(0xFF221A12),
    onSurfaceVariant = Color(0xFFD8C29D),
    surfaceContainer = Color(0xFF17110A),
    surfaceContainerHigh = Color(0xFF261C10),
    outline = Color(0xFF5A4630),
    outlineVariant = Color(0xFF5E492D),
)

private val WebShapes = Shapes(
    extraSmall = RoundedCornerShape(0.dp),
    small = RoundedCornerShape(0.dp),
    medium = RoundedCornerShape(0.dp),
    large = RoundedCornerShape(0.dp),
    extraLarge = RoundedCornerShape(0.dp),
)

val MedeoSans = FontFamily(Font(R.font.medeo_sans, FontWeight.Normal))
val MedeoPixel = FontFamily(Font(R.font.medeo_pixel, FontWeight.Normal))
val JetBrainsMono = FontFamily(Font(R.font.jetbrains_mono, FontWeight.Normal))

private val WebTypography = Typography().run {
    copy(
        displayLarge = displayLarge.copy(fontFamily = MedeoSans),
        displayMedium = displayMedium.copy(fontFamily = MedeoSans),
        displaySmall = displaySmall.copy(fontFamily = MedeoSans),
        headlineLarge = headlineLarge.copy(fontFamily = MedeoSans),
        headlineMedium = headlineMedium.copy(fontFamily = MedeoSans),
        headlineSmall = headlineSmall.copy(fontFamily = MedeoSans),
        titleLarge = titleLarge.copy(fontFamily = MedeoSans),
        titleMedium = titleMedium.copy(fontFamily = MedeoSans),
        titleSmall = titleSmall.copy(fontFamily = MedeoSans),
        bodyLarge = bodyLarge.copy(fontFamily = MedeoSans),
        bodyMedium = bodyMedium.copy(fontFamily = MedeoSans),
        bodySmall = bodySmall.copy(fontFamily = MedeoSans),
        labelLarge = labelLarge.copy(fontFamily = MedeoSans),
        labelMedium = labelMedium.copy(fontFamily = MedeoSans),
        labelSmall = labelSmall.copy(fontFamily = MedeoSans),
    )
}

@Composable
fun GoonchessTheme(darkTheme: Boolean? = null, content: @Composable () -> Unit) {
    val colors = if (darkTheme ?: isSystemInDarkTheme()) DarkColors else LightColors
    MaterialTheme(
        colorScheme = colors,
        shapes = WebShapes,
        typography = WebTypography,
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
