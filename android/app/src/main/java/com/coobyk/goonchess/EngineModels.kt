package com.coobyk.goonchess

import kotlinx.serialization.Serializable

@Serializable
data class Vec(val x: Int, val y: Int)

@Serializable
data class Tile(
    val terrain: String = "normal",
    val target: Vec? = null,
)

@Serializable
data class BoardConfig(
    val width: Int,
    val height: Int,
    val tiles: List<List<Tile>> = emptyList(),
)

@Serializable
data class TeamConfig(
    val id: String,
    val name: String,
    val color: String,
    val forward: String,
)

@Serializable
data class PieceFlags(
    val jump: Boolean = false,
    val mustCapture: Boolean = false,
    val uncapturable: Boolean = false,
    val royal: Boolean = false,
    val movesOnce: Boolean = false,
    val mirror: Boolean = true,
    val enPassant: Boolean = false,
    val dice: Boolean = false,
    val random: Boolean = false,
    val predator: Boolean = false,
)

@Serializable
data class Promotion(val typeIds: List<String> = emptyList())

@Serializable
data class PieceArtLayer(
    val shape: String,
    val x: Double,
    val y: Double,
    val scale: Double,
    val crown: Boolean? = null,
)

@Serializable
data class PieceType(
    val id: String,
    val name: String,
    val icon: String = "custom",
    val symbol: String = "?",
    val value: Double = 0.0,
    val flags: PieceFlags = PieceFlags(),
    val promotion: Promotion? = null,
    val lives: Int? = null,
    val presentation: String? = null,
    val art: List<PieceArtLayer>? = null,
    val images: List<String?>? = null,
)

@Serializable
data class SetupPiece(
    val typeId: String,
    val team: String,
    val x: Int,
    val y: Int,
)

@Serializable
data class WinCondition(
    val id: String,
    val kind: String,
    val threshold: Int? = null,
)

@Serializable
data class Variant(
    val schema: Int = 1,
    val id: String,
    val name: String,
    val description: String = "",
    val board: BoardConfig,
    val teams: List<TeamConfig>,
    val pieceTypes: List<PieceType> = emptyList(),
    val setup: List<SetupPiece> = emptyList(),
    val winConditions: List<WinCondition> = emptyList(),
    val rules: List<String>? = null,
    val randomSeed: Int? = null,
)

@Serializable
data class PieceInstance(
    val id: String,
    val typeId: String,
    val team: String,
    val hasMoved: Boolean = false,
    val orientation: Int? = null,
    val lives: Int? = null,
    val staggered: Boolean? = null,
    val displaced: Vec? = null,
    val promotedFrom: String? = null,
)

@Serializable
data class CapturedPiece(
    val team: String,
    val typeId: String,
    val by: String,
)

@Serializable
data class RollState(val pieceId: String, val value: Int)

@Serializable
data class MoveRecord(
    val move: Move? = null,
    val team: String,
    val notation: String,
    val san: String? = null,
    val capturedName: String? = null,
)

@Serializable
data class GameState(
    val variant: Variant,
    val board: List<List<String?>>,
    val pieces: Map<String, PieceInstance>,
    val pieceTypes: Map<String, PieceType>,
    val turn: String,
    val moveHistory: List<MoveRecord> = emptyList(),
    val captured: List<CapturedPiece> = emptyList(),
    val winner: String? = null,
    val scores: Map<String, Double> = emptyMap(),
    val checks: Map<String, Int>? = null,
    val hands: Map<String, Map<String, Int>>? = null,
    val roll: RollState? = null,
    val status: String = "active",
)

@Serializable
data class TemplateInfo(
    val id: String,
    val name: String,
    val description: String,
)

@Serializable
data class Move(
    val pass: Boolean? = null,
    val from: Vec,
    val to: Vec,
    val pieceId: String,
    val finalTo: Vec,
    val promotionTypeId: String? = null,
    val promotionOptions: List<String>? = null,
    val roll: Int? = null,
    val drop: DropRef? = null,
) {
    val key: String get() = "$pieceId:${from.x},${from.y}->${finalTo.x},${finalTo.y}:${drop?.typeId.orEmpty()}"
}

@Serializable
data class DropRef(val typeId: String)

data class UiMove(
    val move: Move,
    val rawJson: String,
)

data class EngineGame(
    val stateJson: String,
    val state: GameState,
    val check: Boolean,
)
