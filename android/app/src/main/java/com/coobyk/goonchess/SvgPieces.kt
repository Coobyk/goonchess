package com.coobyk.goonchess

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.util.Base64
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import com.caverock.androidsvg.SVG
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import kotlin.math.roundToInt

private const val SVG_RENDER_SIZE = 180
private const val LIGHT_FILL = "#ffffff"
private const val DARK_FILL = "#111827"
private const val LIGHT_LINE = "#000000"
private const val DARK_LINE = "#e5e7eb"

private val iconCodes = mapOf(
    "king" to "K",
    "queen" to "Q",
    "rook" to "R",
    "bishop" to "B",
    "knight" to "N",
    "pawn" to "P",
)

private val shapeAssets = mapOf(
    "king" to "wK.svg",
    "queen" to "wQ.svg",
    "rook" to "wR.svg",
    "bishop" to "wB.svg",
    "knight" to "wN.svg",
    "pawn" to "wP.svg",
)

private val crowns = mapOf(
    "king" to doubleArrayOf(0.0, 0.0, 45.0, 21.0),
    "queen" to doubleArrayOf(0.0, 0.0, 45.0, 27.0),
    "rook" to doubleArrayOf(0.0, 0.0, 45.0, 17.0),
    "bishop" to doubleArrayOf(0.0, 0.0, 45.0, 28.0),
    "knight" to doubleArrayOf(0.0, 0.0, 45.0, 21.0),
    "pawn" to doubleArrayOf(0.0, 0.0, 45.0, 24.0),
)

private val assetCache = mutableMapOf<String, String?>()

private fun readAsset(context: Context, path: String): String? = synchronized(assetCache) {
    if (assetCache.containsKey(path)) return@synchronized assetCache[path]
    val value = runCatching {
        context.assets.open(path).bufferedReader().use { it.readText() }
    }.getOrNull()
    assetCache[path] = value
    value
}

private fun innerSvg(document: String): String =
    document.substringAfter("<svg", document)
        .substringAfter('>', "")
        .substringBeforeLast("</svg>")

private fun paint(markup: String, light: Boolean): String {
    val fill = if (light) LIGHT_FILL else DARK_FILL
    val line = if (light) LIGHT_LINE else DARK_LINE
    return markup
        .replace("fill=\"#fff\"", "fill=\"$fill\"")
        .replace("fill=\"#000\"", "fill=\"$line\"")
        .replace("stroke=\"#000\"", "stroke=\"$line\"")
        .replace("stroke=\"#ececec\"", "stroke=\"$line\"")
}

private fun paintRainbow(markup: String, light: Boolean): String {
    val fill = if (light) LIGHT_FILL else DARK_FILL
    val eyes = if (light) "#1f2937" else "#e5e7eb"
    return markup
        .replace("fill=\"#fff\"", "fill=\"$fill\"")
        .replace("fill=\"#000\"", "fill=\"$eyes\"")
        .replace("stroke=\"#000\"", "stroke=\"url(#rainbow)\"")
        .replace("stroke=\"#ececec\"", "stroke=\"url(#rainbow)\"")
}

private fun number(value: Double): String =
    if (value == value.roundToInt().toDouble()) value.roundToInt().toString() else value.toString()

private fun shapeMarkup(context: Context, shape: String): String? {
    val asset = shapeAssets[shape] ?: return null
    return readAsset(context, "pieces/cburnett/$asset")?.let(::innerSvg)
}

private fun composedArtSvg(context: Context, art: List<PieceArtLayer>, light: Boolean): String? {
    val layers = mutableListOf<String>()
    val clips = mutableListOf<String>()
    art.forEachIndexed { index, layer ->
        val raw = shapeMarkup(context, layer.shape) ?: return null
        val markup = paint(raw, light)
        val transform = "translate(${number(layer.x)} ${number(layer.y)}) scale(${number(layer.scale)})"
        if (layer.crown == true) {
            val crown = crowns[layer.shape] ?: return null
            clips += "<clipPath id=\"crown-$index\"><rect x=\"${number(crown[0])}\" y=\"${number(crown[1])}\" width=\"${number(crown[2])}\" height=\"${number(crown[3])}\"/></clipPath>"
            layers += "<g transform=\"$transform\"><g clip-path=\"url(#crown-$index)\">$markup</g></g>"
        } else {
            layers += "<g transform=\"$transform\">$markup</g>"
        }
    }
    return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\" width=\"45\" height=\"45\"><defs>${clips.joinToString("")}</defs><g stroke-linecap=\"round\" stroke-linejoin=\"round\">${layers.joinToString("")}</g></svg>"
}

private fun rainbowSvg(context: Context, shape: String, light: Boolean): String? {
    val raw = shapeMarkup(context, shape) ?: return null
    val colors = if (light) {
        listOf("#c2453f", "#c99b23", "#5a9e28", "#2f7ec4", "#7b46b3")
    } else {
        listOf("#f08a8a", "#f0cf6a", "#8fd06a", "#6fb0ea", "#b48ce0")
    }
    val stops = colors.mapIndexed { index, color ->
        "<stop offset=\"${(index * 100) / (colors.size - 1)}%\" stop-color=\"$color\"/>"
    }.joinToString("")
    return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\" width=\"45\" height=\"45\"><defs><linearGradient id=\"rainbow\" x1=\"0\" y1=\"1\" x2=\"1\" y2=\"0\" spreadMethod=\"repeat\">$stops</linearGradient></defs><g fill-rule=\"evenodd\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.6\">${paintRainbow(raw, light)}</g></svg>"
}

private fun svgDataUri(uri: String): String? {
    if (!uri.startsWith("data:image/svg")) return null
    val comma = uri.indexOf(',')
    if (comma < 0) return null
    val metadata = uri.substringBefore(',')
    val payload = uri.substring(comma + 1)
    return runCatching {
        if (metadata.endsWith(";base64")) {
            String(Base64.decode(payload, Base64.DEFAULT), StandardCharsets.UTF_8)
        } else {
            URLDecoder.decode(payload, StandardCharsets.UTF_8.name())
        }
    }.getOrNull()
}

fun pieceSvg(context: Context, piece: PieceType, teamIndex: Int): String? {
    piece.images?.getOrNull(teamIndex)?.let(::svgDataUri)?.let { return it }
    if (piece.presentation == "boss") return readAsset(context, "pieces/boss/boss.svg")
    piece.art?.takeIf { it.isNotEmpty() }?.let { art ->
        composedArtSvg(context, art, teamIndex == 0)?.let { return it }
    }
    if (piece.flags.random) {
        shapeAssets[piece.icon]?.let {
            return rainbowSvg(context, piece.icon, teamIndex == 0)
        }
    }
    val code = iconCodes[piece.icon] ?: return null
    val side = if (teamIndex == 0) "w" else "b"
    return readAsset(context, "pieces/cburnett/$side$code.svg")
}

private fun bitmapForSvg(svg: String): android.graphics.Bitmap? = runCatching {
    val document = SVG.getFromString(svg)
    document.setDocumentWidth(SVG_RENDER_SIZE.toFloat())
    document.setDocumentHeight(SVG_RENDER_SIZE.toFloat())
    val bitmap = Bitmap.createBitmap(SVG_RENDER_SIZE, SVG_RENDER_SIZE, Bitmap.Config.ARGB_8888)
    val canvas = android.graphics.Canvas(bitmap)
    document.renderToCanvas(canvas)
    bitmap
}.getOrNull()

private val pieceBitmapCache = android.util.LruCache<String, Bitmap>(64)
private val pieceRenderCache = android.util.LruCache<String, Bitmap>(64)

private fun cachedBitmapForSvg(svg: String): Bitmap? =
    pieceBitmapCache.get(svg) ?: bitmapForSvg(svg)?.also { pieceBitmapCache.put(svg, it) }

private fun cachedRenderForSvg(svg: String): Bitmap? =
    pieceRenderCache.get(svg) ?: cachedBitmapForSvg(svg)?.let { bitmap ->
        compositePieceBitmap(bitmap)?.also { pieceRenderCache.put(svg, it) }
    }


private fun compositePieceBitmap(bitmap: Bitmap): Bitmap? = runCatching {
    val composite = Bitmap.createBitmap(bitmap.width, bitmap.height, Bitmap.Config.ARGB_8888)
    val canvas = android.graphics.Canvas(composite)
    val shadowPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
        colorFilter = PorterDuffColorFilter(0x73000000, PorterDuff.Mode.SRC_IN)
        maskFilter = BlurMaskFilter(7f, BlurMaskFilter.Blur.NORMAL)
    }
    canvas.drawBitmap(bitmap, 0f, 8f, shadowPaint)
    canvas.drawBitmap(bitmap, 0f, 0f, null)
    composite
}.getOrNull()

fun warmPieceCache(context: Context) {
    Thread {
        val appContext = context.applicationContext
        for (code in iconCodes.values) {
            for (side in listOf("w", "b")) {
                readAsset(appContext, "pieces/cburnett/$side$code.svg")?.let(::cachedRenderForSvg)
            }
        }
    }.apply { isDaemon = true }.start()
}

@Composable
fun GoonPiece(
    piece: PieceType,
    teamIndex: Int,
    size: Dp,
    modifier: Modifier = Modifier,
    muted: Boolean = false,
) {
    val context = LocalContext.current
    val svg = remember(context, piece, teamIndex) { pieceSvg(context, piece, teamIndex) }
    if (svg != null) {
        val bitmap = remember(svg) { cachedRenderForSvg(svg) }
        if (bitmap != null) {
            val image = remember(bitmap) { bitmap.asImageBitmap() }
            Canvas(modifier = modifier.size(size)) {
                val canvasSize = this.size
                val width = canvasSize.width.roundToInt().coerceAtLeast(1)
                val height = canvasSize.height.roundToInt().coerceAtLeast(1)
                val alpha = if (muted) 0.7f else 1f
                drawImage(image, dstSize = IntSize(width, height), alpha = alpha)
            }
            return
        }
    }
    Text(
        text = piece.symbol.ifBlank { piece.name.firstOrNull()?.toString() ?: "?" },
        color = if (teamIndex == 0) Color(0xFFF8FAFC) else Color(0xFF111827),
        fontSize = (size.value * 0.58).sp,
        fontWeight = FontWeight.Bold,
        modifier = modifier,
    )
}
