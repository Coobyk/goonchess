package com.coobyk.goonchess

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.shape.CircleShape


private val grainBrushes = mutableMapOf<String, ShaderBrush>()

private fun stripeBrush(cellPx: Int, grain: Color): ShaderBrush = grainBrushes.getOrPut("stripe:$cellPx:${grain.value}") {
    val bitmap = android.graphics.Bitmap.createBitmap(1, cellPx + 1, android.graphics.Bitmap.Config.ARGB_8888)
    bitmap.setPixel(
        0,
        cellPx,
        android.graphics.Color.argb(
            (grain.alpha * 255).toInt(),
            (grain.red * 255).toInt(),
            (grain.green * 255).toInt(),
            (grain.blue * 255).toInt(),
        ),
    )
    object : ShaderBrush() {
        override fun createShader(size: androidx.compose.ui.geometry.Size): android.graphics.Shader =
            ImageShader(bitmap.asImageBitmap(), TileMode.Repeated, TileMode.Repeated)
    }
}

private fun grainBrush(cellPx: Int, grain: Color): ShaderBrush = grainBrushes.getOrPut("$cellPx:${grain.value}") {
    val side = (cellPx * 2).coerceAtLeast(2)
    val bitmap = android.graphics.Bitmap.createBitmap(side, side, android.graphics.Bitmap.Config.ARGB_8888)
    val canvas = android.graphics.Canvas(bitmap)
    val paint = android.graphics.Paint().apply {
        color = android.graphics.Color.argb(
            (grain.alpha * 255).toInt(),
            (grain.red * 255).toInt(),
            (grain.green * 255).toInt(),
            (grain.blue * 255).toInt(),
        )
    }
    canvas.drawRect(0f, 0f, cellPx.toFloat(), cellPx.toFloat(), paint)
    canvas.drawRect(cellPx.toFloat(), cellPx.toFloat(), side.toFloat(), side.toFloat(), paint)
    object : ShaderBrush() {
        override fun createShader(size: androidx.compose.ui.geometry.Size): android.graphics.Shader =
            ImageShader(bitmap.asImageBitmap(), TileMode.Repeated, TileMode.Repeated)
    }
}

fun Modifier.pixelPanel(
    background: Color,
    edge: Color,
    shadow: Color,
    shadowSize: Dp = 5.dp,
    grain: Color = edge.copy(alpha = 0.045f),
    striped: Boolean = false,
): Modifier = this
    .drawBehind {
        val shadowPx = shadowSize.toPx()
        drawRect(shadow, topLeft = Offset(shadowPx, shadowPx), size = size)
        drawRect(background)
        if (background != Color.Transparent) {
            val cell = 2.dp.toPx().toInt().coerceAtLeast(1)
            drawRect(brush = if (striped) stripeBrush(cell, grain) else grainBrush(cell, grain))
        }
    }
    .border(2.dp, edge)

@Composable
fun pixelEdge(): Color = MaterialTheme.colorScheme.onBackground

@Composable
fun pixelShadow(): Color = if (MaterialTheme.colorScheme.background.luminance() < 0.5f) Color(0x5CFF9000) else Color(0xD118130A)

enum class WebIconKind { PLAY, VARIANTS, MAKER, LEARN, UNDO, RESTART, BOT, CLOCK, TURN, EXPORT, SHARE, SOUND, SOUND_OFF, THEME, MOON, CHEVRON_LEFT, CHEVRON_RIGHT, CHEVRON_DOWN }

@Composable
fun WebIcon(kind: WebIconKind, color: Color, modifier: Modifier = Modifier) {
    val res = when (kind) {
        WebIconKind.PLAY -> R.drawable.ic_swords
        WebIconKind.VARIANTS -> R.drawable.ic_library
        WebIconKind.MAKER -> R.drawable.ic_wrench
        WebIconKind.LEARN -> R.drawable.ic_book_open
        WebIconKind.UNDO -> R.drawable.ic_undo
        WebIconKind.RESTART -> R.drawable.ic_restart
        WebIconKind.BOT -> R.drawable.ic_bot
        WebIconKind.CLOCK -> R.drawable.ic_timer
        WebIconKind.TURN -> R.drawable.ic_flip_horizontal
        WebIconKind.EXPORT -> R.drawable.ic_download
        WebIconKind.SHARE -> R.drawable.ic_file_braces
        WebIconKind.SOUND -> R.drawable.ic_volume
        WebIconKind.SOUND_OFF -> R.drawable.ic_volume_x
        WebIconKind.THEME -> R.drawable.ic_sun
        WebIconKind.MOON -> R.drawable.ic_moon
        WebIconKind.CHEVRON_LEFT -> R.drawable.ic_chevron_left
        WebIconKind.CHEVRON_RIGHT -> R.drawable.ic_chevron_right
        WebIconKind.CHEVRON_DOWN -> R.drawable.ic_chevron_down
    }
    Image(
        painter = painterResource(res),
        contentDescription = null,
        colorFilter = ColorFilter.tint(color),
        modifier = modifier.size(20.dp),
    )
}

@Composable
fun WebButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: WebIconKind? = null,
    primary: Boolean = false,
    active: Boolean = false,
    enabled: Boolean = true,
    compact: Boolean = false,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val bg = when {
        !enabled -> MaterialTheme.colorScheme.surfaceVariant
        primary || active -> MaterialTheme.colorScheme.primary
        else -> MaterialTheme.colorScheme.surface
    }
    val fg = when {
        !enabled -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .55f)
        primary || active -> MaterialTheme.colorScheme.onPrimary
        else -> MaterialTheme.colorScheme.onSurface
    }
    val pressModifier = Modifier.graphicsLayer {
        translationX = if (pressed && enabled) 2.dp.toPx() else 0f
        translationY = if (pressed && enabled) 2.dp.toPx() else 0f
    }
    Box(
        modifier = modifier
            .height(if (compact) 42.dp else 44.dp)
            .then(pressModifier)
            .pixelPanel(bg, pixelEdge(), pixelShadow(), shadowSize = if (pressed && enabled) 1.dp else 3.dp, striped = true)
            .clickable(interactionSource = interaction, indication = null, enabled = enabled, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 3.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            if (icon != null) WebIcon(icon, fg, Modifier.size(16.dp))
            Text(label.uppercase(), color = fg, fontFamily = MedeoPixel, fontSize = if (compact) 10.sp else 11.sp, lineHeight = 11.sp, maxLines = 1)
        }
    }
}

@Composable
fun DitherStrip(modifier: Modifier = Modifier, height: Dp = 5.dp) {
    Canvas(modifier.fillMaxWidth().height(height)) {
        val cell = 2.dp.toPx()
        var x = 0f
        var i = 0
        while (x < size.width) {
            val rows = when (i % 4) { 0 -> 3; 1 -> 2; 2 -> 2; else -> 1 }
            for (r in 0 until rows) {
                drawRect(Color(0xFFFF9000), topLeft = Offset(x, r * cell), size = androidx.compose.ui.geometry.Size(cell, cell))
            }
            x += cell
            i++
        }
    }
}

@Composable
fun GoonLogo(modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Text("Goon", fontFamily = MedeoPixel, fontSize = 18.sp, color = MaterialTheme.colorScheme.onBackground)
        Box(Modifier.padding(start = 4.dp).background(MaterialTheme.colorScheme.primary).padding(horizontal = 5.dp, vertical = 1.dp)) {
            Text("chess", fontFamily = MedeoPixel, fontSize = 18.sp, color = MaterialTheme.colorScheme.onPrimary)
        }
    }
}

@Composable
fun WebHeader(variantName: String, onOpenVariants: () -> Unit, onCycleTheme: () -> Unit = {}, soundEnabled: Boolean = true, onToggleSound: () -> Unit = {}, onShare: () -> Unit = {}) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background.copy(alpha = .96f))
            .statusBarsPadding()
            .border(0.dp, Color.Transparent)
    ) {
        Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            GoonLogo()
            val variantInteraction = remember { MutableInteractionSource() }
            val variantPressed by variantInteraction.collectIsPressedAsState()
            Row(
                Modifier
                    .padding(start = 8.dp)
                    .height(44.dp)
                    .graphicsLayer {
                        val scale = if (variantPressed) 0.95f else 1f
                        scaleX = scale
                        scaleY = scale
                    }
                    .clip(CircleShape)
                    .border(1.dp, pixelEdge(), CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f))
                    .clickable(interactionSource = variantInteraction, indication = null, onClick = onOpenVariants)
                    .padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(variantName, fontFamily = MedeoPixel, fontSize = 12.sp, maxLines = 1)
                WebIcon(WebIconKind.CHEVRON_DOWN, MaterialTheme.colorScheme.onSurfaceVariant, Modifier.padding(start = 4.dp).size(12.dp))
            }
            Box(Modifier.weight(1f))
            WebHeaderAction(onClick = onShare) { WebIcon(WebIconKind.SHARE, MaterialTheme.colorScheme.onBackground) }
            val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
            WebHeaderAction(onClick = onToggleSound) { WebIcon(if (soundEnabled) WebIconKind.SOUND else WebIconKind.SOUND_OFF, if (soundEnabled) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .45f)) }
            WebHeaderAction(onClick = onCycleTheme) { WebIcon(if (dark) WebIconKind.THEME else WebIconKind.MOON, MaterialTheme.colorScheme.onBackground) }
        }
        DitherStrip()
        Box(Modifier.fillMaxWidth().height(2.dp).background(pixelEdge()))
    }
}

@Composable
private fun WebHeaderAction(onClick: () -> Unit, content: @Composable () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Box(
        Modifier
            .size(40.dp)
            .graphicsLayer {
                val scale = if (pressed) 0.95f else 1f
                scaleX = scale
                scaleY = scale
            }
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}

@Composable
fun WebBottomNav(tab: AppTab, variantsOpen: Boolean, onTab: (AppTab) -> Unit, onVariants: () -> Unit) {
    Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.background.copy(alpha = .96f)).navigationBarsPadding()) {
        Box(Modifier.fillMaxWidth().height(2.dp).background(pixelEdge()))
        Row(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
            WebNavItem("Play", WebIconKind.PLAY, !variantsOpen && tab == AppTab.PLAY, Modifier.weight(1f)) { onTab(AppTab.PLAY) }
            WebNavItem("Variants", WebIconKind.VARIANTS, variantsOpen, Modifier.weight(1f), onVariants)
            WebNavItem("Maker", WebIconKind.MAKER, !variantsOpen && tab == AppTab.MAKER, Modifier.weight(1f)) { onTab(AppTab.MAKER) }
            WebNavItem("Learn", WebIconKind.LEARN, !variantsOpen && tab == AppTab.LEARN, Modifier.weight(1f)) { onTab(AppTab.LEARN) }
        }
    }
}

@Composable
private fun WebNavItem(label: String, icon: WebIconKind, active: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Column(
        modifier
            .fillMaxHeight()
            .graphicsLayer {
                val scale = if (pressed) 0.95f else 1f
                scaleX = scale
                scaleY = scale
            }
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(Modifier.fillMaxWidth().height(2.dp)) {
            if (active) Box(Modifier.align(Alignment.TopCenter).size(width = 32.dp, height = 2.dp).background(MaterialTheme.colorScheme.primary))
        }
        WebIcon(icon, color, Modifier.size(20.dp))
        Text(label, color = color, fontFamily = MedeoPixel, fontSize = 10.sp)
    }
}
