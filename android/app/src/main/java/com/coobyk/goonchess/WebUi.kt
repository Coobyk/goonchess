package com.coobyk.goonchess

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

fun Modifier.pixelPanel(
    background: Color,
    edge: Color,
    shadow: Color,
    shadowSize: Dp = 5.dp,
    grain: Color = edge.copy(alpha = 0.045f),
): Modifier = this
    .drawBehind {
        val shadowPx = shadowSize.toPx()
        drawRect(shadow, topLeft = Offset(shadowPx, shadowPx), size = size)
        drawRect(background)
        val cell = 2.dp.toPx()
        var y = 0f
        var row = 0
        while (y < size.height) {
            var x = if (row % 2 == 0) 0f else cell
            while (x < size.width) {
                drawRect(grain, topLeft = Offset(x, y), size = androidx.compose.ui.geometry.Size(cell, cell))
                x += cell * 2
            }
            y += cell
            row++
        }
    }
    .border(2.dp, edge)

@Composable
fun pixelEdge(): Color = MaterialTheme.colorScheme.onBackground

@Composable
fun pixelShadow(): Color = if (androidx.compose.foundation.isSystemInDarkTheme()) Color(0x5CFF9000) else Color(0xD118130A)

enum class WebIconKind { PLAY, VARIANTS, MAKER, LEARN, UNDO, RESTART, BOT, CLOCK, TURN, EXPORT, SHARE, SOUND, THEME, CHEVRON_LEFT, CHEVRON_RIGHT, CHEVRON_DOWN }

@Composable
fun WebIcon(kind: WebIconKind, color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier.size(20.dp)) {
        val stroke = Stroke(width = size.minDimension * 0.105f, cap = androidx.compose.ui.graphics.StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round)
        fun line(x1: Float, y1: Float, x2: Float, y2: Float) = drawLine(color, Offset(x1, y1), Offset(x2, y2), stroke.width)
        val w = size.width
        val h = size.height
        when (kind) {
            WebIconKind.PLAY -> {
                line(w * .2f, h * .78f, w * .78f, h * .2f)
                line(w * .2f, h * .2f, w * .78f, h * .78f)
                line(w * .22f, h * .22f, w * .38f, h * .38f)
                line(w * .62f, h * .62f, w * .78f, h * .78f)
            }
            WebIconKind.VARIANTS -> {
                line(w * .2f, h * .15f, w * .2f, h * .85f)
                line(w * .5f, h * .15f, w * .5f, h * .85f)
                line(w * .8f, h * .15f, w * .8f, h * .85f)
            }
            WebIconKind.MAKER -> {
                line(w * .2f, h * .8f, w * .72f, h * .28f)
                drawCircle(color, stroke.width, Offset(w * .72f, h * .28f))
                line(w * .72f, h * .28f, w * .84f, h * .16f)
            }
            WebIconKind.LEARN -> {
                val p = Path().apply {
                    moveTo(w * .12f, h * .25f); lineTo(w * .5f, h * .36f); lineTo(w * .88f, h * .25f)
                    moveTo(w * .12f, h * .25f); lineTo(w * .12f, h * .76f); lineTo(w * .5f, h * .86f); lineTo(w * .88f, h * .76f); lineTo(w * .88f, h * .25f)
                    moveTo(w * .5f, h * .36f); lineTo(w * .5f, h * .86f)
                }
                drawPath(p, color, style = stroke)
            }
            WebIconKind.UNDO -> {
                val p = Path().apply { moveTo(w*.72f,h*.72f); cubicTo(w*.35f,h*.82f,w*.2f,h*.58f,w*.34f,h*.36f); cubicTo(w*.48f,h*.2f,w*.68f,h*.26f,w*.72f,h*.36f) }
                drawPath(p,color,style=stroke); line(w*.28f,h*.2f,w*.3f,h*.48f); line(w*.3f,h*.48f,w*.55f,h*.38f)
            }
            WebIconKind.RESTART -> {
                drawArc(color, 30f, 290f, false, style = stroke)
                line(w*.72f,h*.12f,w*.78f,h*.38f); line(w*.78f,h*.38f,w*.54f,h*.34f)
            }
            WebIconKind.BOT -> {
                drawRoundRect(color, style = stroke, topLeft = Offset(w*.2f,h*.3f), size = androidx.compose.ui.geometry.Size(w*.6f,h*.5f), cornerRadius = androidx.compose.ui.geometry.CornerRadius(w*.08f))
                line(w*.5f,h*.12f,w*.5f,h*.3f); drawCircle(color, stroke.width*.7f, Offset(w*.5f,h*.12f))
                drawCircle(color, stroke.width*.65f, Offset(w*.36f,h*.53f)); drawCircle(color, stroke.width*.65f, Offset(w*.64f,h*.53f))
                line(w*.38f,h*.69f,w*.62f,h*.69f)
            }
            WebIconKind.CLOCK -> {
                drawCircle(color, style = stroke, radius = w*.36f, center = center)
                line(w*.5f,h*.5f,w*.5f,h*.26f); line(w*.5f,h*.5f,w*.66f,h*.58f)
            }
            WebIconKind.TURN -> {
                line(w*.25f,h*.22f,w*.75f,h*.22f); line(w*.75f,h*.22f,w*.62f,h*.1f); line(w*.75f,h*.22f,w*.62f,h*.34f)
                line(w*.75f,h*.78f,w*.25f,h*.78f); line(w*.25f,h*.78f,w*.38f,h*.66f); line(w*.25f,h*.78f,w*.38f,h*.9f)
            }
            WebIconKind.EXPORT -> {
                line(w*.5f,h*.16f,w*.5f,h*.66f); line(w*.5f,h*.16f,w*.32f,h*.34f); line(w*.5f,h*.16f,w*.68f,h*.34f)
                line(w*.22f,h*.66f,w*.22f,h*.84f); line(w*.22f,h*.84f,w*.78f,h*.84f); line(w*.78f,h*.84f,w*.78f,h*.66f)
            }
            WebIconKind.SHARE -> {
                drawRect(color, style = stroke, topLeft = Offset(w*.24f,h*.18f), size = androidx.compose.ui.geometry.Size(w*.52f,h*.64f))
                line(w*.35f,h*.38f,w*.65f,h*.38f); line(w*.35f,h*.53f,w*.65f,h*.53f); line(w*.35f,h*.68f,w*.55f,h*.68f)
            }
            WebIconKind.SOUND -> {
                val p=Path().apply { moveTo(w*.18f,h*.42f); lineTo(w*.38f,h*.42f); lineTo(w*.58f,h*.24f); lineTo(w*.58f,h*.76f); lineTo(w*.38f,h*.58f); lineTo(w*.18f,h*.58f); close() }
                drawPath(p,color,style=stroke); drawArc(color,-55f,110f,false,topLeft=Offset(w*.52f,h*.28f),size=androidx.compose.ui.geometry.Size(w*.36f,h*.44f),style=stroke)
            }
            WebIconKind.THEME -> {
                drawCircle(color, style = stroke, radius = w*.25f, center = center)
                for (i in 0 until 8) {
                    val a = Math.toRadians(i * 45.0)
                    line((w*.5f + Math.cos(a).toFloat()*w*.34f), (h*.5f + Math.sin(a).toFloat()*h*.34f), (w*.5f + Math.cos(a).toFloat()*w*.44f), (h*.5f + Math.sin(a).toFloat()*h*.44f))
                }
            }
            WebIconKind.CHEVRON_LEFT -> { line(w*.65f,h*.2f,w*.35f,h*.5f); line(w*.35f,h*.5f,w*.65f,h*.8f) }
            WebIconKind.CHEVRON_RIGHT -> { line(w*.35f,h*.2f,w*.65f,h*.5f); line(w*.65f,h*.5f,w*.35f,h*.8f) }
            WebIconKind.CHEVRON_DOWN -> { line(w*.25f,h*.38f,w*.5f,h*.63f); line(w*.5f,h*.63f,w*.75f,h*.38f) }
        }
    }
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
    val scale by animateFloatAsState(if (pressed && enabled) 0.95f else 1f, label = "press")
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
    Box(
        modifier = modifier
            .height(if (compact) 42.dp else 44.dp)
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .pixelPanel(bg, pixelEdge(), pixelShadow(), shadowSize = 4.dp)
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
fun WebHeader(variantName: String, onOpenVariants: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background.copy(alpha = .96f))
            .border(0.dp, Color.Transparent)
    ) {
        Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            GoonLogo()
            Row(
                Modifier
                    .padding(start = 8.dp)
                    .height(34.dp)
                    .border(1.dp, pixelEdge())
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f))
                    .clickable(onClick = onOpenVariants)
                    .padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(variantName, fontFamily = MedeoPixel, fontSize = 11.sp, maxLines = 1)
                WebIcon(WebIconKind.CHEVRON_DOWN, MaterialTheme.colorScheme.onSurfaceVariant, Modifier.padding(start = 4.dp).size(12.dp))
            }
            Box(Modifier.weight(1f))
            WebIcon(WebIconKind.SHARE, MaterialTheme.colorScheme.onBackground, Modifier.padding(4.dp))
            WebIcon(WebIconKind.SOUND, MaterialTheme.colorScheme.onBackground, Modifier.padding(4.dp))
            WebIcon(WebIconKind.THEME, MaterialTheme.colorScheme.onBackground, Modifier.padding(4.dp))
        }
        DitherStrip()
        Box(Modifier.fillMaxWidth().height(2.dp).background(pixelEdge()))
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
    Column(
        modifier.fillMaxHeight().clickable(onClick = onClick),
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
