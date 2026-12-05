package com.coobyk.goonchess

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val LightSquare = Color(0xFFF0D9B5)
private val DarkSquare = Color(0xFFB58863)
private val LastMove = Color(0x66F7E26B)
private val Selected = Color(0x8879D70F)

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
    Column(
        modifier = modifier
            .fillMaxWidth()
            .aspectRatio(width.toFloat() / height.toFloat())
            .clip(RoundedCornerShape(20.dp))
            .border(2.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f), RoundedCornerShape(20.dp)),
    ) {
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
                    val normalDark = (x + y) % 2 == 1
                    val base = if (normalDark) DarkSquare else LightSquare
                    val color = tile?.terrain?.let { terrainColor(it, LightSquare, base) } ?: base
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .aspectRatio(1f)
                            .background(color)
                            .clickable { onSquareClick(x, y) },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isLast) Box(Modifier.fillMaxSize().background(LastMove))
                        if (isSelected) Box(Modifier.fillMaxSize().background(Selected))
                        if (x == 0) {
                            Text(
                                text = (height - y).toString(),
                                color = if (normalDark) LightSquare else DarkSquare,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.align(Alignment.TopStart).padding(2.dp),
                            )
                        }
                        if (y == height - 1) {
                            Text(
                                text = ('a' + x).toString(),
                                color = if (normalDark) LightSquare else DarkSquare,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.align(Alignment.BottomEnd).padding(2.dp),
                            )
                        }
                        when (tile?.terrain) {
                            "portal" -> TerrainMark("◎")
                            "oneway" -> TerrainMark("➜")
                            "wall" -> TerrainMark("■")
                            "void" -> TerrainMark("×")
                        }
                        if (instance != null && pieceType != null) {
                            val teamIndex = state.variant.teams.indexOfFirst { it.id == instance.team }.coerceAtLeast(0)
                            Text(
                                text = pieceGlyph(pieceType.icon, teamIndex, pieceType.symbol),
                                color = if (teamIndex == 0) Color.White else Color(0xFF17131D),
                                fontSize = 30.sp,
                                fontWeight = FontWeight.Black,
                                textAlign = TextAlign.Center,
                                style = MaterialTheme.typography.headlineMedium,
                            )
                            if (instance.lives != null && instance.lives > 1) {
                                Text(
                                    text = instance.lives.toString(),
                                    color = Color.White,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(3.dp)
                                        .background(Color(0xFFBA1A1A), CircleShape)
                                        .padding(horizontal = 4.dp, vertical = 1.dp),
                                )
                            }
                        }
                        if (legal != null) {
                            if (pieceId == null) {
                                Box(
                                    Modifier
                                        .fillMaxSize(0.24f)
                                        .background(Color(0xAA2E7D32), CircleShape),
                                )
                            } else {
                                Box(
                                    Modifier
                                        .fillMaxSize(0.88f)
                                        .border(3.dp, Color(0xCC2E7D32), CircleShape),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TerrainMark(mark: String) {
    Text(
        text = mark,
        color = Color(0x99FFFFFF),
        fontSize = 13.sp,
        fontWeight = FontWeight.Bold,
    )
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
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Pocket", style = MaterialTheme.typography.labelLarge)
        hand.forEach { (typeId, count) ->
            if (count <= 0) return@forEach
            val type = state.pieceTypes[typeId]
            val selected = selectedType == typeId
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(14.dp))
                    .background(
                        if (selected) MaterialTheme.colorScheme.primaryContainer
                        else MaterialTheme.colorScheme.surfaceVariant,
                    )
                    .clickable { onSelect(typeId) }
                    .padding(horizontal = 10.dp, vertical = 7.dp),
            ) {
                Text(
                    text = "${pieceGlyph(type?.icon ?: "custom", 0, type?.symbol ?: "?")} ×$count",
                    color = MaterialTheme.colorScheme.onSurface,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}
