package com.coobyk.goonchess

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val LightSquare = Color(0xFFF0D9B5)
private val DarkSquare = Color(0xFFB58863)
private val LightCoordinateInk = Color(0xFF6F4527)
private val DarkCoordinateInk = Color(0xFFF8E8CA)
private val LastMove = Color(0x40FACC15)
private val CaptureRing = Color(0xB3F43F5E)
private val CheckRing = Color(0xFFF43F5E)

@Composable
fun GoonBoard(
    state: GameState,
    selected: Vec?,
    legalMoves: List<UiMove>,
    onSquareClick: (Int, Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val width = state.variant.board.width
    val height = state.variant.board.height
    val lastMove = state.moveHistory.lastOrNull()?.move
    val corner = RoundedCornerShape(6.dp)

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .aspectRatio(width.toFloat() / height.toFloat())
            .shadow(14.dp, corner, ambientColor = Color.Black, spotColor = Color.Black)
            .clip(corner),
    ) {
        val cell = maxWidth / width
        Column(Modifier.fillMaxSize()) {
            for (y in 0 until height) {
                Row(modifier = Modifier.weight(1f)) {
                    for (x in 0 until width) {
                        val pieceId = state.board.getOrNull(y)?.getOrNull(x)
                        val instance = pieceId?.let(state.pieces::get)
                        val pieceType = instance?.typeId?.let(state.pieceTypes::get)
                        val target = Vec(x, y)
                        val legal = legalMoves.firstOrNull { it.move.finalTo == target }
                        val isSelected = selected == target
                        val isLast = lastMove?.finalTo == target || lastMove?.from == target
                        val tile = state.variant.board.tiles.getOrNull(y)?.getOrNull(x)
                        val dark = (x + y) % 2 == 1
                        val base = if (dark) DarkSquare else LightSquare

                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .aspectRatio(1f)
                                .background(base)
                                .semantics { contentDescription = "square-$x-$y" }
                                .clickable { onSquareClick(x, y) },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (isLast) Box(Modifier.fillMaxSize().background(LastMove))
                            TerrainVisual(tile?.terrain)

                            if (x == 0) {
                                Text(
                                    text = (height - y).toString(),
                                    color = if (dark) DarkCoordinateInk else LightCoordinateInk,
                                    fontSize = 9.sp,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.align(Alignment.TopStart).padding(start = 4.dp, top = 3.dp),
                                )
                            }
                            if (y == height - 1) {
                                Text(
                                    text = ('a' + x).toString(),
                                    color = if (dark) DarkCoordinateInk else LightCoordinateInk,
                                    fontSize = 9.sp,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.align(Alignment.BottomEnd).padding(end = 4.dp, bottom = 3.dp),
                                )
                            }

                            if (instance != null && pieceType != null) {
                                val teamIndex = state.variant.teams.indexOfFirst { it.id == instance.team }.coerceAtLeast(0)
                                val selectedScale = if (isSelected) selectedPieceScale() else 1f
                                GoonPiece(
                                    piece = pieceType,
                                    teamIndex = teamIndex,
                                    size = cell * 0.78f,
                                    modifier = Modifier.graphicsLayer {
                                        scaleX = selectedScale
                                        scaleY = selectedScale
                                    },
                                )
                                val maxLives = pieceType.lives ?: 1
                                if (maxLives > 1) {
                                    Text(
                                        text = "${instance.lives ?: maxLives} / $maxLives ♥" + if (instance.staggered == true) " · STAGGERED" else "",
                                        color = Color(0xFFFCA5A5),
                                        fontSize = 10.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier
                                            .align(Alignment.BottomCenter)
                                            .padding(bottom = 2.dp)
                                            .background(Color(0xF2090A0D), RoundedCornerShape(999.dp))
                                            .border(1.dp, Color(0x99F87171), RoundedCornerShape(999.dp))
                                            .padding(horizontal = 6.dp, vertical = 2.dp),
                                    )
                                }
                            }

                            if (legal != null) {
                                if (pieceId == null) {
                                    Box(
                                        Modifier
                                            .fillMaxSize(0.25f)
                                            .background(Color(0x66000000), CircleShape)
                                            .border(2.dp, Color(0xCCFFFFFF), CircleShape),
                                    )
                                } else {
                                    Box(
                                        Modifier
                                            .fillMaxSize(0.84f)
                                            .border(3.dp, CaptureRing, RoundedCornerShape(4.dp)),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun selectedPieceScale(): Float {
    val transition = rememberInfiniteTransition(label = "selected-piece")
    val scale by transition.animateFloat(
        initialValue = 1f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(tween(550), RepeatMode.Reverse),
        label = "selected-piece-scale",
    )
    return scale
}

@Composable
private fun TerrainVisual(terrain: String?) {
    when (terrain) {
        "wall" -> Canvas(Modifier.fillMaxSize()) {
            val step = 7.dp.toPx()
            var x = -size.height
            while (x < size.width) {
                drawLine(
                    color = Color(0x40000000),
                    start = Offset(x, size.height),
                    end = Offset(x + size.height, 0f),
                    strokeWidth = 2.dp.toPx(),
                )
                x += step
            }
        }
        "void" -> Box(Modifier.fillMaxSize().background(Color(0xBF000000)))
        "portal", "oneway" -> Box(
            Modifier.fillMaxSize().background(
                Brush.radialGradient(
                    listOf(Color(0x8C38BDF8), Color(0x1F38BDF8), Color.Transparent),
                ),
            ),
        )
    }
}

@Composable
fun PocketRow(
    state: GameState,
    controlledTeam: String,
    selectedType: String?,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val hand = state.hands?.get(controlledTeam).orEmpty()
    if (hand.isEmpty()) return
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Pocket", style = MaterialTheme.typography.labelLarge)
        hand.forEach { (typeId, count) ->
            if (count <= 0) return@forEach
            val type = state.pieceTypes[typeId] ?: return@forEach
            val teamIndex = state.variant.teams.indexOfFirst { it.id == controlledTeam }.coerceAtLeast(0)
            val selected = selectedType == typeId
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(
                        if (selected) MaterialTheme.colorScheme.secondaryContainer
                        else Color.Transparent,
                    )
                    .border(
                        1.dp,
                        if (selected) MaterialTheme.colorScheme.outline else Color.Transparent,
                        RoundedCornerShape(8.dp),
                    )
                    .clickable { onSelect(typeId) }
                    .padding(horizontal = 7.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                GoonPiece(type, teamIndex, 22.dp)
                Text("×$count", style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}
