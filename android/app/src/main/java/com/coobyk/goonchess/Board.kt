package com.coobyk.goonchess

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.LinearEasing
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import kotlin.math.sin
import kotlinx.coroutines.delay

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
    turnView: Int = 0,
) {
    val width = state.variant.board.width
    val height = state.variant.board.height
    val lastMove = state.moveHistory.lastOrNull()?.move
    val blackToMove = state.variant.teams.indexOfFirst { it.id == state.turn } % 2 == 1
    val flipBoard = turnView == 1 && blackToMove
    val rotatePieces = turnView == 2 && blackToMove

    val positions = buildMap {
        state.board.forEachIndexed { py, row ->
            row.forEachIndexed { px, id -> if (id != null) put(id, Vec(px, py)) }
        }
    }
    val previousPositionsState = remember { mutableStateOf(positions) }
    val previousPiecesState = remember { mutableStateOf(state.pieces) }
    val previousPositions = previousPositionsState.value
    val previousPieces = previousPiecesState.value
    LaunchedEffect(positions, state.pieces) {
        delay(320)
        previousPositionsState.value = positions
        previousPiecesState.value = state.pieces
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .aspectRatio(width.toFloat() / height.toFloat())
            .pixelPanel(Color.Transparent, pixelEdge(), pixelShadow(), shadowSize = 4.dp),
    ) {
        val cell = maxWidth / width
        Column(Modifier.fillMaxSize()) {
            for (displayY in 0 until height) {
                val y = if (flipBoard) height - 1 - displayY else displayY
                Row(modifier = Modifier.weight(1f)) {
                    for (displayX in 0 until width) {
                        val x = if (flipBoard) width - 1 - displayX else displayX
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
                                    fontFamily = JetBrainsMono,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.align(Alignment.TopStart).padding(start = 4.dp, top = 3.dp),
                                )
                            }
                            if (y == height - 1) {
                                Text(
                                    text = ('a' + x).toString(),
                                    color = if (dark) DarkCoordinateInk else LightCoordinateInk,
                                    fontSize = 9.sp,
                                    fontFamily = JetBrainsMono,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.align(Alignment.BottomEnd).padding(end = 4.dp, bottom = 3.dp),
                                )
                            }

                            val departedId = previousPositions.entries.firstOrNull { it.value == target && it.key !in positions }?.key
                            val departedInstance = departedId?.let(previousPieces::get)
                            val departedType = departedInstance?.typeId?.let(state.pieceTypes::get)
                            if (departedId != null && departedInstance != null && departedType != null) {
                                DissolvingBoardPiece(
                                    pieceId = departedId,
                                    piece = departedType,
                                    teamIndex = state.variant.teams.indexOfFirst { it.id == departedInstance.team }.coerceAtLeast(0),
                                    cell = cell,
                                )
                            }

                            if (instance != null && pieceType != null) {
                                val teamIndex = state.variant.teams.indexOfFirst { it.id == instance.team }.coerceAtLeast(0)
                                val selectedScale = if (isSelected) selectedPieceScale() else 1f
                                MovingBoardPiece(
                                    pieceId = pieceId,
                                    piece = pieceType,
                                    teamIndex = teamIndex,
                                    target = target,
                                    previous = previousPositions[pieceId],
                                    cell = cell,
                                    selectedScale = selectedScale,
                                    orientation = instance.orientation ?: 0,
                                    turning = state.variant.rules?.contains("turning") == true,
                                    spinning = state.variant.rules?.contains("spinning") == true,
                                    viewerRotation = if (rotatePieces) 180f else 0f,
                                )
                                val maxLives = pieceType.lives ?: 1
                                if (maxLives > 1) {
                                    Text(
                                        text = "${instance.lives ?: maxLives} / $maxLives ♥" + if (instance.staggered == true) " · STAGGERED" else "",
                                        color = Color(0xFFFCA5A5),
                                        fontSize = 10.sp,
                                        fontFamily = JetBrainsMono,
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
private fun DissolvingBoardPiece(pieceId: String, piece: PieceType, teamIndex: Int, cell: androidx.compose.ui.unit.Dp) {
    val progress = remember(pieceId) { Animatable(0f) }
    LaunchedEffect(pieceId) {
        progress.animateTo(1f, tween(200, easing = CubicBezierEasing(0.4f, 0f, 1f, 1f)))
    }
    val t = progress.value
    GoonPiece(
        piece = piece,
        teamIndex = teamIndex,
        size = cell * 0.78f,
        modifier = Modifier.graphicsLayer {
            alpha = 1f - t
            scaleX = 1f - 0.65f * t
            scaleY = 1f - 0.65f * t
        },
    )
}

@Composable
private fun MovingBoardPiece(
    pieceId: String,
    piece: PieceType,
    teamIndex: Int,
    target: Vec,
    previous: Vec?,
    cell: androidx.compose.ui.unit.Dp,
    selectedScale: Float,
    orientation: Int,
    turning: Boolean,
    spinning: Boolean,
    viewerRotation: Float,
) {
    val appeared = previous == null
    val moved = previous != null && previous != target
    val progress = remember(pieceId) { Animatable(if (moved || appeared) 0f else 1f) }
    LaunchedEffect(target, previous) {
        if (moved || appeared) {
            progress.snapTo(0f)
            progress.animateTo(1f, tween(240, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)))
        } else {
            progress.snapTo(1f)
        }
    }
    val cellPx = with(androidx.compose.ui.platform.LocalDensity.current) { cell.toPx() }
    val t = progress.value
    val lift = if (moved) sin(t * Math.PI).toFloat() * 0.08f else 0f
    val popScale = if (appeared) 0.1f + 0.9f * t else 1f
    val alpha = if (appeared) t.coerceIn(0f, 1f) else 1f
    val turnRotation by animateFloatAsState(if (turning) orientation * 45f else 0f, tween(380, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)), label = "piece-turn")
    val spinRotation = if (spinning) continuousPieceRotation() else 0f
    val animated = moved || appeared || selectedScale != 1f || turning || spinning || viewerRotation != 0f
    val visualModifier = if (animated) {
        Modifier.graphicsLayer {
            val dx = if (moved) (previous!!.x - target.x) * cellPx * (1f - t) else 0f
            val dy = if (moved) (previous!!.y - target.y) * cellPx * (1f - t) else 0f
            translationX = dx
            translationY = dy
            val totalScale = selectedScale * (1f + lift) * popScale
            scaleX = totalScale
            scaleY = totalScale
            this.alpha = alpha
            rotationZ = turnRotation + spinRotation + viewerRotation
        }
    } else {
        Modifier
    }
    GoonPiece(
        piece = piece,
        teamIndex = teamIndex,
        size = cell * 0.78f,
        modifier = visualModifier,
    )
}

@Composable
private fun continuousPieceRotation(): Float {
    val transition = rememberInfiniteTransition(label = "spinning-piece")
    val rotation by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(2400, easing = LinearEasing), RepeatMode.Restart),
        label = "spinning-piece-rotation",
    )
    return rotation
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
