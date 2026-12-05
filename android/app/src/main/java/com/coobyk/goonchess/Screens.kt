package com.coobyk.goonchess

import androidx.compose.foundation.background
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
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.GridOn
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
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
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

private enum class AppTab(val label: String) {
    PLAY("Play"),
    VARIANTS("Variants"),
    MAKER("Maker"),
    ABOUT("About"),
}

@Composable
fun GoonchessApp(model: GameViewModel) {
    val ui by model.ui.collectAsState()
    var tab by remember { mutableStateOf(AppTab.PLAY) }
    val snackbar = remember { SnackbarHostState() }

    LaunchedEffect(ui.error) {
        ui.error?.let {
            snackbar.showSnackbar(it)
            model.clearError()
        }
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = tab == AppTab.PLAY,
                    onClick = { tab = AppTab.PLAY },
                    icon = { Icon(Icons.Default.PlayArrow, contentDescription = null) },
                    label = { Text("Play") },
                )
                NavigationBarItem(
                    selected = tab == AppTab.VARIANTS,
                    onClick = { tab = AppTab.VARIANTS },
                    icon = { Icon(Icons.Default.GridOn, contentDescription = null) },
                    label = { Text("Variants") },
                )
                NavigationBarItem(
                    selected = tab == AppTab.MAKER,
                    onClick = { tab = AppTab.MAKER },
                    icon = { Icon(Icons.Default.Build, contentDescription = null) },
                    label = { Text("Maker") },
                )
                NavigationBarItem(
                    selected = tab == AppTab.ABOUT,
                    onClick = { tab = AppTab.ABOUT },
                    icon = { Icon(Icons.Default.Info, contentDescription = null) },
                    label = { Text("About") },
                )
            }
        },
    ) { padding ->
        when (tab) {
            AppTab.PLAY -> PlayScreen(model, ui, padding)
            AppTab.VARIANTS -> VariantsScreen(model, ui, padding)
            AppTab.MAKER -> MakerScreen(model, padding) { tab = AppTab.PLAY }
            AppTab.ABOUT -> AboutScreen(padding)
        }
    }
}

@Composable
private fun PlayScreen(model: GameViewModel, ui: GameUiState, padding: PaddingValues) {
    val state = ui.state
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (ui.loading || state == null) {
            Spacer(Modifier.height(100.dp))
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            Text("Loading the exact Goonchess rules engine…", textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            return@Column
        }

        StatusCard(ui, state, model)
        GoonBoard(
            state = state,
            selected = ui.selected,
            legalMoves = ui.legalMoves,
            onSquareClick = model::selectSquare,
        )
        PocketRow(
            state = state,
            controlledTeam = model.controlledTeamId(state),
            selectedType = ui.selectedPocketType,
            onSelect = model::selectPocket,
        )

        Text("Opponent", style = MaterialTheme.typography.labelLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            BotLevel.entries.forEach { level ->
                FilterChip(
                    selected = ui.botLevel == level,
                    onClick = { model.setBotLevel(level) },
                    label = { Text(level.label) },
                )
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(onClick = model::undo, enabled = ui.canUndo, modifier = Modifier.weight(1f)) {
                Text("Undo")
            }
            OutlinedButton(onClick = model::passIfStaggered, modifier = Modifier.weight(1f)) {
                Text("Pass")
            }
        }

        if (state.moveHistory.isNotEmpty()) {
            ElevatedCard(shape = MaterialTheme.shapes.large) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Moves", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    state.moveHistory.chunked(2).forEachIndexed { index, pair ->
                        Text(
                            text = "${index + 1}. " + pair.joinToString("  ") { it.san ?: it.notation },
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
        }
    }

    ui.pendingPromotion?.let { pending ->
        val pieces = state?.pieceTypes.orEmpty()
        AlertDialog(
            onDismissRequest = model::cancelPromotion,
            title = { Text("Promote to") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    pending.move.promotionOptions.orEmpty().forEach { typeId ->
                        val type = pieces[typeId]
                        Button(onClick = { model.choosePromotion(typeId) }, modifier = Modifier.fillMaxWidth()) {
                            Text(type?.name ?: typeId)
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = model::cancelPromotion) { Text("Cancel") } },
        )
    }
}

@Composable
private fun StatusCard(ui: GameUiState, state: GameState, model: GameViewModel) {
    val turnTeam = state.variant.teams.firstOrNull { it.id == state.turn }
    val controlledTeam = state.variant.teams.firstOrNull { it.id == model.controlledTeamId(state) }
    val status = when {
        state.winner == "draw" -> "Draw"
        state.winner != null -> "${state.variant.teams.firstOrNull { it.id == state.winner }?.name ?: state.winner} wins"
        ui.botThinking -> "Bot is thinking…"
        controlledTeam?.id != state.turn -> "${controlledTeam?.name ?: "Controlled"} to move (${turnTeam?.name ?: state.turn}'s turn)"
        else -> "${turnTeam?.name ?: state.turn} to move"
    }
    ElevatedCard(
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.elevatedCardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier
                    .size(18.dp)
                    .background(parseColor(turnTeam?.color, MaterialTheme.colorScheme.primary), CircleShape),
            )
            Column(Modifier.weight(1f)) {
                Text(state.variant.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(status, style = MaterialTheme.typography.bodyMedium)
                if (ui.check && state.winner == null) {
                    Text("Check", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
                state.roll?.let { Text("Dice roll: ${it.value}", fontWeight = FontWeight.Bold) }
            }
        }
    }
}

@Composable
private fun VariantsScreen(model: GameViewModel, ui: GameUiState, padding: PaddingValues) {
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
                    onPlay = { model.newCustomGame(entry) },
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
                onPlay = { model.newGame(template.id) },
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
            .clip(RoundedCornerShape(18.dp))
            .borderedEditor(),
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
                            Text(
                                pieceGlyph(preset?.icon ?: "custom", if (placement.second == "white") 0 else 1, preset?.symbol ?: "?"),
                                color = if (placement.second == "white") Color.White else Color.Black,
                                fontWeight = FontWeight.Black,
                            )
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
private fun AboutScreen(padding: PaddingValues) {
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
