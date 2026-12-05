package com.coobyk.goonchess

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

enum class AppTab(val label: String) {
    PLAY("Play"),
    MAKER("Maker"),
    LEARN("Learn"),
}

@Composable
fun GoonchessApp(model: GameViewModel) {
    val ui by model.ui.collectAsState()
    var tab by remember { mutableStateOf(AppTab.PLAY) }
    var variantsOpen by remember { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    val variantName = ui.state?.variant?.name ?: "Classic Chess"

    LaunchedEffect(ui.error) {
        ui.error?.let {
            snackbar.showSnackbar(it)
            model.clearError()
        }
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = { WebHeader(variantName) { variantsOpen = true } },
        bottomBar = {
            WebBottomNav(
                tab = tab,
                variantsOpen = variantsOpen,
                onTab = {
                    tab = it
                    variantsOpen = false
                },
                onVariants = { variantsOpen = true },
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when (tab) {
                AppTab.PLAY -> PlayScreen(model, ui, PaddingValues(0.dp))
                AppTab.MAKER -> MakerScreen(model, PaddingValues(0.dp)) { tab = AppTab.PLAY }
                AppTab.LEARN -> LearnScreen(PaddingValues(0.dp))
            }
            if (variantsOpen) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(Color(0x99000000))
                        .clickable { variantsOpen = false },
                )
                Column(
                    Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .fillMaxSize(0.82f)
                        .pixelPanel(MaterialTheme.colorScheme.surface, pixelEdge(), pixelShadow(), shadowSize = 0.dp),
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Variants", fontFamily = MedeoPixel, fontSize = 20.sp, modifier = Modifier.weight(1f))
                        WebButton("Close", { variantsOpen = false }, compact = true)
                    }
                    VariantsScreen(model, ui, PaddingValues(0.dp)) {
                        variantsOpen = false
                        tab = AppTab.PLAY
                    }
                }
            }
        }
    }
}

@Composable
private fun PlayScreen(model: GameViewModel, ui: GameUiState, padding: PaddingValues) {
    val state = ui.state
    var opponentOpen by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (ui.loading || state == null) {
            Spacer(Modifier.height(100.dp))
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            Text("Loading the exact Goonchess rules engine…", textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            return@Column
        }

        val bottomTeamIndex = 0
        val topTeamIndex = if (state.variant.teams.size > 1) 1 else 0
        val bottomTeam = state.variant.teams[bottomTeamIndex]
        val topTeam = state.variant.teams[topTeamIndex]

        if (state.winner != null) {
            ElevatedCard(shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            if (state.winner == "draw") "Draw" else "${state.variant.teams.firstOrNull { it.id == state.winner }?.name ?: state.winner} wins",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(statusText(state.status), style = MaterialTheme.typography.bodySmall)
                    }
                    Button(onClick = model::restart) { Text("Play again") }
                }
            }
        }

        TeamPlate(
            state = state,
            team = topTeam,
            active = state.turn == topTeam.id && state.winner == null,
            inCheck = ui.check && model.controlledTeamId(state) == topTeam.id,
            selectedPocketType = ui.selectedPocketType,
            onSelectPocket = model::selectPocket,
        )

        GoonBoard(
            state = state,
            selected = ui.selected,
            legalMoves = ui.legalMoves,
            onSquareClick = model::selectSquare,
        )

        TeamPlate(
            state = state,
            team = bottomTeam,
            active = state.turn == bottomTeam.id && state.winner == null,
            inCheck = ui.check && model.controlledTeamId(state) == bottomTeam.id,
            selectedPocketType = ui.selectedPocketType,
            onSelectPocket = model::selectPocket,
        )

        MoveTicker(state, ui.canUndo, ui.canRedo, model::undo, model::redo)

        Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                WebButton("Undo", model::undo, Modifier.weight(1f), WebIconKind.UNDO, enabled = ui.canUndo)
                WebButton("Restart", model::restart, Modifier.weight(1f), WebIconKind.RESTART)
                WebButton(if (ui.botThinking) "Bot…" else "Opponent", { opponentOpen = true }, Modifier.weight(1f), WebIconKind.BOT, active = ui.botLevel != BotLevel.OFF)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                WebButton("Clock", {}, Modifier.weight(1f), WebIconKind.CLOCK, enabled = false)
                WebButton("Turn view", {}, Modifier.weight(1f), WebIconKind.TURN, enabled = false)
                WebButton("Export", {}, Modifier.weight(1f), WebIconKind.EXPORT, enabled = false)
            }
        }

        if (state.variant.rules?.contains("staggered") == true || state.pieces.values.any { it.staggered == true }) {
            TextButton(onClick = model::passIfStaggered, modifier = Modifier.fillMaxWidth()) { Text("Pass staggered turn") }
        }
    }

    if (opponentOpen) {
        AlertDialog(
            onDismissRequest = { opponentOpen = false },
            title = { Text("Opponent") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    BotLevel.entries.forEach { level ->
                        Button(
                            onClick = {
                                model.setBotLevel(level)
                                opponentOpen = false
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(if (ui.botLevel == level) "✓ ${level.label}" else level.label)
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { opponentOpen = false }) { Text("Close") } },
        )
    }

    ui.pendingPromotion?.let { pending ->
        val pieces = state?.pieceTypes.orEmpty()
        val teamIndex = state?.variant?.teams?.indexOfFirst { it.id == state.turn }?.coerceAtLeast(0) ?: 0
        AlertDialog(
            onDismissRequest = model::cancelPromotion,
            title = { Text("Promote to") },
            text = {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    pending.move.promotionOptions.orEmpty().forEach { typeId ->
                        val type = pieces[typeId]
                        if (type != null) {
                            OutlinedButton(onClick = { model.choosePromotion(typeId) }) {
                                GoonPiece(type, teamIndex, 34.dp)
                            }
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = model::cancelPromotion) { Text("Cancel") } },
        )
    }
}

private fun statusText(status: String): String = when (status) {
    "checkmate" -> "Checkmate"
    "royal-captured" -> "Royal captured"
    "eliminated" -> "Army eliminated"
    "points" -> "Point target reached"
    "stalemate" -> "Stalemate — draw"
    "timeout" -> "Time ran out"
    "threefold" -> "Draw by threefold repetition"
    "center" -> "The king took the hill"
    "three-check" -> "The third check"
    "antichess" -> "No pieces, or no move to make"
    "race" -> "The king reached the far rank"
    "resign" -> "Resigned"
    "predator-kill" -> "The King slew the Predator"
    "predator-depletion" -> "The Predator ate every pawn and minor piece"
    "jealousy" -> "The jealous King exploded"
    else -> "Game over"
}

@Composable
private fun TeamPlate(
    state: GameState,
    team: TeamConfig,
    active: Boolean,
    inCheck: Boolean,
    selectedPocketType: String?,
    onSelectPocket: (String) -> Unit,
) {
    val teamIndex = state.variant.teams.indexOfFirst { it.id == team.id }.coerceAtLeast(0)
    val valueOf = { typeId: String -> state.pieceTypes[typeId]?.value ?: 0.0 }
    val lostValue = state.captured.filter { it.team == team.id }.sumOf { valueOf(it.typeId) }
    val otherLostValue = state.captured.filter { it.team != team.id }.sumOf { valueOf(it.typeId) }
    val advantage = otherLostValue - lostValue
    val pocket = state.hands?.get(team.id).orEmpty().filter { it.value > 0 }
    val captured = state.captured.filter { it.team == team.id }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .pixelPanel(
                if (active) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface,
                pixelEdge(),
                pixelShadow(),
                shadowSize = 4.dp,
            )
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier
                .size(10.dp)
                .background(parseColor(team.color, MaterialTheme.colorScheme.primary), CircleShape),
        )
        Text(
            team.name,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
        )
        if (inCheck) {
            Text("Check", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
        }
        if (state.variant.rules?.contains("threeCheck") == true) {
            Text("${state.checks?.get(team.id) ?: 0}/3", style = MaterialTheme.typography.labelSmall)
        }
        Row(
            modifier = Modifier.weight(1f).horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(2.dp, Alignment.End),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (pocket.isNotEmpty()) {
                pocket.forEach { (typeId, count) ->
                    val type = state.pieceTypes[typeId] ?: return@forEach
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(7.dp))
                            .background(if (selectedPocketType == typeId) MaterialTheme.colorScheme.primaryContainer else Color.Transparent)
                            .clickable { onSelectPocket(typeId) }
                            .padding(horizontal = 4.dp, vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        GoonPiece(type, teamIndex, 20.dp)
                        Text("×$count", style = MaterialTheme.typography.labelSmall)
                    }
                }
            } else {
                captured.forEach { capture ->
                    val type = state.pieceTypes[capture.typeId] ?: return@forEach
                    GoonPiece(type, teamIndex, 18.dp, muted = true)
                }
                if (captured.isEmpty()) {
                    Text(if (state.hands != null) "Pocket empty" else "", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        if (advantage != 0.0) {
            Text(
                text = (if (advantage > 0) "+" else "") + if (advantage % 1.0 == 0.0) advantage.toInt().toString() else advantage.toString(),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun MoveTicker(
    state: GameState,
    canUndo: Boolean,
    canRedo: Boolean,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TickerArrow(WebIconKind.CHEVRON_LEFT, canUndo, onUndo)
        Row(
            modifier = Modifier
                .weight(1f)
                .height(44.dp)
                .pixelPanel(MaterialTheme.colorScheme.surface, pixelEdge(), pixelShadow(), shadowSize = 4.dp)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 7.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (state.moveHistory.isEmpty()) {
                Text("No moves yet.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontFamily = MedeoSans, fontSize = 12.sp)
            } else {
                Text("Start", color = MaterialTheme.colorScheme.onSurfaceVariant, fontFamily = JetBrainsMono, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 6.dp))
                state.moveHistory.forEachIndexed { index, move ->
                    val label = if (index % 2 == 0) "${index / 2 + 1}. ${move.san ?: move.notation}" else (move.san ?: move.notation)
                    val current = index == state.moveHistory.lastIndex
                    Text(
                        label,
                        fontFamily = JetBrainsMono,
                        fontSize = 11.sp,
                        color = if (current) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = if (current) FontWeight.Bold else FontWeight.Normal,
                        modifier = Modifier
                            .background(if (current) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent)
                            .padding(horizontal = 6.dp, vertical = 5.dp),
                    )
                }
            }
        }
        TickerArrow(WebIconKind.CHEVRON_RIGHT, canRedo, onRedo)
    }
}

@Composable
private fun TickerArrow(kind: WebIconKind, enabled: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
            .pixelPanel(MaterialTheme.colorScheme.surface, pixelEdge(), pixelShadow(), shadowSize = 4.dp)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        WebIcon(kind, if (enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .4f))
    }
}

@Composable
private fun VariantsScreen(model: GameViewModel, ui: GameUiState, padding: PaddingValues, onPlayed: () -> Unit = {}) {
    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text("Variants", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
            Text("All built-in web variants use the same rules engine on Android.")
        }
        if (ui.customVariants.isNotEmpty()) {
            item { Text("Your variants", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
            items(ui.customVariants, key = { it.variant.id }) { entry ->
                VariantCard(
                    name = entry.variant.name,
                    description = entry.variant.description,
                    onPlay = { model.newCustomGame(entry); onPlayed() },
                    trailing = {
                        TextButton(onClick = { model.deleteCustomVariant(entry.variant.id) }) { Text("Delete") }
                    },
                )
            }
        }
        item { Text("Built in", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        items(ui.templates, key = { it.id }) { template ->
            VariantCard(
                name = template.name,
                description = template.description,
                onPlay = { model.newGame(template.id); onPlayed() },
            )
        }
    }
}

@Composable
private fun VariantCard(
    name: String,
    description: String,
    onPlay: () -> Unit,
    trailing: (@Composable () -> Unit)? = null,
) {
    ElevatedCard(shape = MaterialTheme.shapes.large) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                if (description.isNotBlank()) Text(description, style = MaterialTheme.typography.bodySmall)
            }
            trailing?.invoke()
            Button(onClick = onPlay) { Text("Play") }
        }
    }
}

private data class MakerPieceSpec(
    val id: String,
    val name: String,
    val icon: String,
    val symbol: String,
    val value: Double,
    val movement: String,
    val captureMovement: String? = null,
    val pawnCharge: Boolean = false,
    val royal: Boolean = false,
)

private val makerPresets = listOf(
    MakerPieceSpec("king", "King", "king", "K", 0.0, "king", royal = true),
    MakerPieceSpec("queen", "Queen", "queen", "Q", 9.0, "queen"),
    MakerPieceSpec("rook", "Rook", "rook", "R", 5.0, "rook"),
    MakerPieceSpec("bishop", "Bishop", "bishop", "B", 3.0, "bishop"),
    MakerPieceSpec("knight", "Knight", "knight", "N", 3.0, "knight"),
    MakerPieceSpec("pawn", "Pawn", "pawn", "P", 1.0, "forward", captureMovement = "pawnCapture", pawnCharge = true),
)

@Composable
private fun MakerScreen(model: GameViewModel, padding: PaddingValues, onPlay: () -> Unit) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("My Variant") }
    var description by remember { mutableStateOf("Made on Android.") }
    var width by remember { mutableIntStateOf(8) }
    var height by remember { mutableIntStateOf(8) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val enabledPieces = remember { mutableStateMapOf<String, Boolean>().apply { makerPresets.forEach { put(it.id, true) } } }
    val rules = remember { mutableStateMapOf<String, Boolean>() }
    val wins = remember { mutableStateMapOf<String, Boolean>().apply { put("checkmate", true); put("kingCapture", true) } }
    val terrain = remember { mutableStateMapOf<Pair<Int, Int>, String>() }
    var terrainMode by remember { mutableStateOf("portal") }
    var placementPiece by remember { mutableStateOf("pawn") }
    var editorMode by remember { mutableStateOf("placement") }
    val placements = remember { mutableStateMapOf<Pair<Int, Int>, Pair<String, String>>() }
    var placementTeam by remember { mutableStateOf("white") }

    fun resetPlacements() {
        placements.clear()
        val back = listOf("rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook")
        if (width >= 8 && height >= 2) {
            back.take(width).forEachIndexed { x, id ->
                placements[x to 0] = id to "black"
                placements[x to height - 1] = id to "white"
            }
            for (x in 0 until width) {
                placements[x to 1] = "pawn" to "black"
                placements[x to height - 2] = "pawn" to "white"
            }
        } else {
            placements[width / 2 to 0] = "king" to "black"
            placements[width / 2 to height - 1] = "king" to "white"
        }
    }

    LaunchedEffect(width, height) { resetPlacements() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Variant Maker", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
        OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Name") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = description, onValueChange = { description = it }, label = { Text("Description") }, modifier = Modifier.fillMaxWidth())

        DimensionStepper("Width", width, { width = it }, 4..12)
        DimensionStepper("Height", height, { height = it }, 4..12)

        Text("Pieces", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        makerPresets.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { piece ->
                    FilterChip(
                        selected = enabledPieces[piece.id] == true,
                        onClick = { enabledPieces[piece.id] = enabledPieces[piece.id] != true },
                        label = { Text(piece.name) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        Text("Rules", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        RuleChips(
            values = listOf("atomic", "crazyhouse", "forcedCapture", "noCheck", "noCastle", "predator", "loyalty", "hypergamy", "spinning", "turning", "puppet"),
            selected = rules,
        )
        Text("Win conditions", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        RuleChips(
            values = listOf("checkmate", "kingCapture", "elimination", "points", "center", "threeCheck", "antichess", "race", "predator"),
            selected = wins,
        )

        Text("Terrain", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            listOf("portal", "wall", "void", "oneway").forEach { kind ->
                FilterChip(
                    selected = editorMode == "terrain" && terrainMode == kind,
                    onClick = {
                        editorMode = "terrain"
                        terrainMode = kind
                    },
                    label = { Text(kind.replaceFirstChar { it.uppercase() }) },
                )
            }
            FilterChip(selected = editorMode == "erase", onClick = { editorMode = "erase" }, label = { Text("Erase") })
        }

        Text("Placement", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = placementTeam == "white" && editorMode == "placement", onClick = { placementTeam = "white"; editorMode = "placement" }, label = { Text("White") })
            FilterChip(selected = placementTeam == "black" && editorMode == "placement", onClick = { placementTeam = "black"; editorMode = "placement" }, label = { Text("Black") })
            TextButton(onClick = { resetPlacements() }) { Text("Reset army") }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            makerPresets.filter { enabledPieces[it.id] == true }.forEach { piece ->
                FilterChip(
                    selected = placementPiece == piece.id && editorMode == "placement",
                    onClick = { placementPiece = piece.id; editorMode = "placement" },
                    label = { Text(piece.symbol) },
                )
            }
        }

        MakerBoardEditor(
            width = width,
            height = height,
            terrain = terrain,
            placements = placements,
            placementTeam = placementTeam,
            placementPiece = placementPiece,
            terrainMode = terrainMode,
            editorMode = editorMode,
        )

        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(
                enabled = !busy,
                modifier = Modifier.weight(1f),
                onClick = {
                    scope.launch {
                        busy = true
                        error = null
                        runCatching {
                            val raw = buildVariantJson(model, name, description, width, height, enabledPieces, rules, wins, terrain, placements)
                            model.saveCustomVariant(raw)
                            raw
                        }.onSuccess { raw ->
                            model.newCustomGame(raw)
                            onPlay()
                        }.onFailure { error = it.message }
                        busy = false
                    }
                },
            ) { Text(if (busy) "Building…" else "Save and play") }
            OutlinedButton(
                enabled = !busy,
                modifier = Modifier.weight(1f),
                onClick = {
                    scope.launch {
                        busy = true
                        error = null
                        runCatching {
                            model.saveCustomVariant(buildVariantJson(model, name, description, width, height, enabledPieces, rules, wins, terrain, placements))
                        }.onFailure { error = it.message }
                        busy = false
                    }
                },
            ) { Text("Save") }
        }
    }
}

@Composable
private fun DimensionStepper(label: String, value: Int, onChange: (Int) -> Unit, range: IntRange) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        OutlinedButton(onClick = { if (value > range.first) onChange(value - 1) }) { Text("−") }
        Text(value.toString(), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        OutlinedButton(onClick = { if (value < range.last) onChange(value + 1) }) { Text("+") }
    }
}

@Composable
private fun RuleChips(values: List<String>, selected: MutableMap<String, Boolean>) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        values.chunked(3).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { value ->
                    FilterChip(
                        selected = selected[value] == true,
                        onClick = { selected[value] = selected[value] != true },
                        label = { Text(value) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun MakerBoardEditor(
    width: Int,
    height: Int,
    terrain: MutableMap<Pair<Int, Int>, String>,
    placements: MutableMap<Pair<Int, Int>, Pair<String, String>>,
    placementTeam: String,
    placementPiece: String,
    terrainMode: String,
    editorMode: String,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .aspectRatio(width.toFloat() / height.toFloat())
            .clip(RoundedCornerShape(6.dp)),
    ) {
        for (y in 0 until height) {
            Row(Modifier.weight(1f)) {
                for (x in 0 until width) {
                    val key = x to y
                    val normalDark = (x + y) % 2 == 1
                    val kind = terrain[key]
                    val color = kind?.let { terrainColor(it, LightSquareEditor, if (normalDark) DarkSquareEditor else LightSquareEditor) }
                        ?: if (normalDark) DarkSquareEditor else LightSquareEditor
                    val placement = placements[key]
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .aspectRatio(1f)
                            .background(color)
                            .clickable {
                                if (placement != null && editorMode == "placement") {
                                    placements.remove(key)
                                } else {
                                    when (editorMode) {
                                        "erase" -> terrain.remove(key)
                                        "terrain" -> terrain[key] = terrainMode
                                        else -> placements[key] = placementPiece to placementTeam
                                    }
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (placement != null) {
                            val preset = makerPresets.firstOrNull { it.id == placement.first }
                            if (preset != null) {
                                GoonPiece(
                                    piece = PieceType(preset.id, preset.name, preset.icon, preset.symbol, preset.value),
                                    teamIndex = if (placement.second == "white") 0 else 1,
                                    size = 28.dp,
                                )
                            }
                        } else when (kind) {
                            "portal" -> Text("◎", color = Color.White)
                            "oneway" -> Text("➜", color = Color.White)
                            "wall" -> Text("■", color = Color.White)
                            "void" -> Text("×", color = Color.White)
                        }
                    }
                }
            }
        }
    }
}

private val LightSquareEditor = Color(0xFFF0D9B5)
private val DarkSquareEditor = Color(0xFFB58863)

private fun Modifier.borderedEditor(): Modifier = this.background(Color(0xFF554B63))

private suspend fun buildVariantJson(
    model: GameViewModel,
    name: String,
    description: String,
    width: Int,
    height: Int,
    enabledPieces: Map<String, Boolean>,
    rules: Map<String, Boolean>,
    wins: Map<String, Boolean>,
    terrain: Map<Pair<Int, Int>, String>,
    placements: Map<Pair<Int, Int>, Pair<String, String>>,
): String {
    val variant = JSONObject(model.blankVariant(width, height))
    variant.put("id", "custom-" + UUID.randomUUID().toString().take(8))
    variant.put("name", name.ifBlank { "Custom Variant" })
    variant.put("description", description)

    val pieces = JSONArray()
    makerPresets.filter { enabledPieces[it.id] == true }.forEach { preset ->
        val flags = JSONObject()
            .put("jump", preset.id == "knight")
            .put("mustCapture", false)
            .put("uncapturable", false)
            .put("royal", preset.royal)
            .put("movesOnce", false)
            .put("mirror", true)
            .put("enPassant", preset.id == "pawn")
            .put("dice", false)
            .put("random", false)
            .put("predator", false)
        val movement = when (preset.movement) {
            "queen" -> "all8"
            "rook" -> "orth"
            "bishop" -> "diag"
            else -> preset.movement
        }
        val spec = JSONObject()
            .put("id", preset.id)
            .put("name", preset.name)
            .put("icon", preset.icon)
            .put("symbol", preset.symbol)
            .put("value", preset.value)
            .put("movement", movement)
            .put("captureMovement", preset.captureMovement ?: "same")
            .put("range", 0)
            .put("pawnCharge", preset.pawnCharge)
            .put("flags", flags)
        val made = JSONObject(model.makePiece(spec.toString()))
        pieces.put(made)
    }
    val promotionTargets = makerPresets
        .filter { enabledPieces[it.id] == true && it.id != "pawn" && !it.royal }
        .sortedByDescending { it.value }
        .take(4)
        .map { it.id }
    if (promotionTargets.isNotEmpty()) {
        for (index in 0 until pieces.length()) {
            val piece = pieces.getJSONObject(index)
            if (piece.optString("id") == "pawn") {
                piece.put("promotion", JSONObject().put("typeIds", JSONArray(promotionTargets)))
            }
        }
    }
    variant.put("pieceTypes", pieces)

    val board = variant.getJSONObject("board")
    val tiles = board.getJSONArray("tiles")
    terrain.forEach { (position, kind) ->
        val (x, y) = position
        if (x in 0 until width && y in 0 until height) {
            tiles.getJSONArray(y).getJSONObject(x).put("terrain", kind)
        }
    }

    val setup = JSONArray()
    placements.forEach { (position, piece) ->
        val (x, y) = position
        val (typeId, team) = piece
        if (x in 0 until width && y in 0 until height && enabledPieces[typeId] == true) {
            setup.put(JSONObject().put("typeId", typeId).put("team", team).put("x", x).put("y", y))
        }
    }
    variant.put("setup", setup)

    val winArray = JSONArray()
    wins.filterValues { it }.keys.forEachIndexed { index, kind ->
        val condition = JSONObject().put("id", "win-$index").put("kind", kind)
        if (kind == "points") condition.put("threshold", 20)
        winArray.put(condition)
    }
    if (winArray.length() == 0) winArray.put(JSONObject().put("id", "win-0").put("kind", "checkmate"))
    variant.put("winConditions", winArray)
    variant.put("rules", JSONArray(rules.filterValues { it }.keys.toList()))
    return variant.toString()
}

@Composable
private fun LearnScreen(padding: PaddingValues) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Goonchess", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Black)
        Text("Native Android chess variants with Material 3 Expressive styling.")
        ElevatedCard(shape = MaterialTheme.shapes.large) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Included", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("• All 21 built-in variants")
                Text("• Exact TypeScript rules engine running offline")
                Text("• Local play, bots, undo, promotions, terrain and Crazyhouse pockets")
                Text("• Custom variant maker and persistence")
            }
        }
        ElevatedCard(shape = MaterialTheme.shapes.large) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Not yet ported", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("Online rooms, cloud sharing, puzzles, analysis, video export, sounds, clocks and the full layered piece-composer canvas are not in this first Android port.")
            }
        }
    }
}
