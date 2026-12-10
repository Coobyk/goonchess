package com.coobyk.goonchess

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.layout.wrapContentHeight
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.AnnotatedString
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
    var soundOpen by remember { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    val clipboard = LocalClipboardManager.current
    val variantName = ui.state?.variant?.name ?: "Classic Chess"

    LaunchedEffect(ui.error) {
        ui.error?.let {
            snackbar.showSnackbar(it)
            model.clearError()
        }
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            WebHeader(variantName, { variantsOpen = true }, model::cycleThemeMode, ui.soundEnabled, { soundOpen = true }) {
                clipboard.setText(AnnotatedString(ui.stateJson.orEmpty()))
            }
        },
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
                AppTab.LEARN -> LearnScreen(PaddingValues(0.dp), model, ui, { tab = AppTab.PLAY }, { tab = AppTab.MAKER })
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
            val winner = ui.state?.winner
            val winnerColor = ui.state?.variant?.teams?.firstOrNull { it.id == winner }?.color?.let { parseColor(it, MaterialTheme.colorScheme.primary) }
            WinConfetti(winner, winnerColor)
        }
    }

    if (soundOpen) {
        AlertDialog(
            onDismissRequest = { soundOpen = false },
            title = { Text("Sound") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    WebButton(if (ui.soundEnabled) "Sounds on" else "Sounds muted", model::toggleSound, Modifier.fillMaxWidth(), WebIconKind.SOUND, active = ui.soundEnabled)
                    Text("Sound pack", style = MaterialTheme.typography.labelMedium)
                    listOf(
                        Triple("wooden", "Wooden", "Real pieces on a real board."),
                        Triple("eightbit", "8-bit", "Chiptune blips and boops."),
                        Triple("memes", "Memes", "Dramatic stings and booms."),
                    ).forEach { (id, label, description) ->
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .pixelPanel(
                                    if (ui.soundPack == id) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                                    pixelEdge(),
                                    pixelShadow(),
                                    shadowSize = 3.dp,
                                )
                                .clickable { model.setSoundPack(id) }
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            Text((if (ui.soundPack == id) "✓ " else "") + label, fontFamily = MedeoPixel, fontSize = 12.sp)
                            Text(description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { soundOpen = false }) { Text("Close") } },
        )
    }
}

@Composable
private fun PlayScreen(model: GameViewModel, ui: GameUiState, padding: PaddingValues) {
    val state = ui.state
    val landscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    val playScrollState = rememberScrollState()
    var opponentOpen by remember { mutableStateOf(false) }
    var clockOpen by remember { mutableStateOf(false) }
    var exportOpen by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .then(if (landscape) Modifier.verticalScroll(playScrollState) else Modifier)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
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
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .pixelPanel(MaterialTheme.colorScheme.surface, pixelEdge(), pixelShadow(), shadowSize = 4.dp)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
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
                WebButton("Play again", model::restart)
            }
        }

        TeamPlate(
            state = state,
            team = topTeam,
            active = state.turn == topTeam.id && state.winner == null,
            inCheck = ui.check && model.controlledTeamId(state) == topTeam.id,
            selectedPocketType = ui.selectedPocketType,
            onSelectPocket = model::selectPocket,
            clockText = clockText(ui, state, topTeam.id),
        )

        GoonBoard(
            state = state,
            selected = ui.selected,
            legalMoves = ui.legalMoves,
            onSquareClick = model::selectSquare,
            onSquareDrop = model::dropPiece,
            turnView = ui.turnView,
        )

        TeamPlate(
            state = state,
            team = bottomTeam,
            active = state.turn == bottomTeam.id && state.winner == null,
            inCheck = ui.check && model.controlledTeamId(state) == bottomTeam.id,
            selectedPocketType = ui.selectedPocketType,
            onSelectPocket = model::selectPocket,
            clockText = clockText(ui, state, bottomTeam.id),
        )

        MoveTicker(state, ui.fullMoveHistory, ui.canUndo, ui.canRedo, model::undo, model::redo, model::jumpToPly)

        Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                WebButton("Undo", model::undo, Modifier.weight(1f), WebIconKind.UNDO, enabled = ui.canUndo)
                WebButton("Restart", model::restart, Modifier.weight(1f), WebIconKind.RESTART)
                val opponentLabel = when {
                    ui.botThinking -> "Bot…"
                    ui.botLevel == BotLevel.OFF -> "Opponent"
                    else -> "Bot · ${state.variant.teams.getOrNull(1)?.name ?: "bot"}"
                }
                WebButton(opponentLabel, { opponentOpen = true }, Modifier.weight(1f), WebIconKind.BOT, active = ui.botLevel != BotLevel.OFF)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                WebButton("Clock", { clockOpen = true }, Modifier.weight(1f), WebIconKind.CLOCK, active = ui.clockMinutes > 0)
                WebButton(if (ui.turnView == 0) "Turn view" else if (ui.turnView == 1) "Turn · board" else "Turn · pieces", model::cycleTurnView, Modifier.weight(1f), WebIconKind.TURN, active = ui.turnView != 0)
                WebButton("Export", { exportOpen = true }, Modifier.weight(1f), WebIconKind.EXPORT)
            }
        }

        if (state.variant.rules?.contains("staggered") == true || state.pieces.values.any { it.staggered == true }) {
            TextButton(onClick = model::passIfStaggered, modifier = Modifier.fillMaxWidth()) { Text("Pass staggered turn") }
        }
    }

    if (exportOpen) {
        val clipboard = LocalClipboardManager.current
        val scope = rememberCoroutineScope()
        AlertDialog(
            onDismissRequest = { exportOpen = false },
            title = { Text("Export") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Copy the game in a form you can save or send.", style = MaterialTheme.typography.bodySmall)
                    WebButton("Copy notation", {
                        val moves = state?.moveHistory.orEmpty().mapIndexed { index, move ->
                            val number = index / 2 + 1
                            if (index % 2 == 0) "$number. ${move.notation}" else "$number… ${move.notation}"
                        }.joinToString("\n")
                        clipboard.setText(AnnotatedString(moves.ifEmpty { "No moves yet." }))
                        exportOpen = false
                    }, Modifier.fillMaxWidth(), WebIconKind.EXPORT)
                    WebButton("Copy GCN", {
                        scope.launch {
                            clipboard.setText(AnnotatedString(model.exportGcn() ?: ui.stateJson.orEmpty()))
                            exportOpen = false
                        }
                    }, Modifier.fillMaxWidth(), WebIconKind.SHARE)
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { exportOpen = false }) { Text("Close") } },
        )
    }

    if (clockOpen) {
        val presets = listOf(
            Triple("No clock", 0, 0), Triple("1 + 0", 1, 0), Triple("3 + 0", 3, 0), Triple("3 + 2", 3, 2),
            Triple("5 + 0", 5, 0), Triple("5 + 3", 5, 3), Triple("10 + 0", 10, 0), Triple("15 + 10", 15, 10),
        )
        AlertDialog(
            onDismissRequest = { clockOpen = false },
            title = { Text("Clock") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Minutes per side, with seconds added after every move. Changing the time control restarts the clock.", style = MaterialTheme.typography.bodySmall)
                    presets.chunked(2).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            row.forEach { (label, minutes, increment) ->
                                WebButton(
                                    label,
                                    {
                                        model.setClock(minutes, increment)
                                        clockOpen = false
                                    },
                                    Modifier.weight(1f),
                                    active = ui.clockMinutes == minutes && ui.clockIncrement == increment,
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { clockOpen = false }) { Text("Close") } },
        )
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


private fun clockText(ui: GameUiState, state: GameState, teamId: String): String? {
    if (ui.clockMinutes <= 0) return null
    var remaining = ui.clockTimes[teamId] ?: (ui.clockMinutes * 60_000L)
    if (ui.clockRunning && ui.clockLastMoveAt != null && state.turn == teamId && state.winner == null) {
        remaining = (remaining - (ui.clockNow - ui.clockLastMoveAt)).coerceAtLeast(0L)
    }
    val totalSeconds = remaining / 1000
    val minutes = totalSeconds / 60
    val seconds = totalSeconds % 60
    return if (minutes >= 1) "%d:%02d".format(minutes, seconds) else "%d.%d".format(seconds, (remaining % 1000) / 100)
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
    clockText: String? = null,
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
        if (clockText != null) {
            Text(
                clockText,
                fontFamily = JetBrainsMono,
                color = MaterialTheme.colorScheme.primary,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
            )
        }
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
                text = (if (advantage > 0) "+" else "") + (if (advantage % 1.0 == 0.0) advantage.toInt().toString() else advantage.toString()) + " pts",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun MoveTicker(
    state: GameState,
    fullMoves: List<MoveRecord>,
    canUndo: Boolean,
    canRedo: Boolean,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onJump: (Int) -> Unit,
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
                .height(48.dp)
                .pixelPanel(MaterialTheme.colorScheme.surface, pixelEdge(), pixelShadow(), shadowSize = 4.dp)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 7.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (fullMoves.isEmpty()) {
                Text("No moves yet.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontFamily = MedeoSans, fontSize = 12.sp)
            } else {
                Text("Start", color = MaterialTheme.colorScheme.onSurfaceVariant, fontFamily = JetBrainsMono, fontSize = 11.sp, fontWeight = if (state.moveHistory.isEmpty()) FontWeight.Bold else FontWeight.Normal, modifier = Modifier.height(40.dp).background(if (state.moveHistory.isEmpty()) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent).wrapContentHeight(Alignment.CenterVertically).clickable(indication = null, interactionSource = remember { MutableInteractionSource() }) { onJump(0) }.padding(horizontal = 6.dp))
                fullMoves.forEachIndexed { index, move ->
                    val label = move.san ?: move.notation
                    val current = index == state.moveHistory.lastIndex
                    Text(
                        label,
                        fontFamily = JetBrainsMono,
                        fontSize = 11.sp,
                        color = if (current) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = if (current) FontWeight.Bold else FontWeight.Normal,
                        modifier = Modifier
                            .height(40.dp)
                            .background(if (current) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent)
                            .wrapContentHeight(Alignment.CenterVertically)
                            .clickable(indication = null, interactionSource = remember { MutableInteractionSource() }) { onJump(index + 1) }
                            .padding(horizontal = 6.dp),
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
    var query by remember { mutableStateOf("") }
    val needle = query.trim().lowercase()
    val custom = ui.customVariants.filter { needle.isEmpty() || it.variant.name.lowercase().contains(needle) }
    val templates = ui.templates.filter { needle.isEmpty() || "${it.name} ${it.description}".lowercase().contains(needle) }
    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        item {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Search variants…") },
                singleLine = true,
                shape = MaterialTheme.shapes.extraSmall,
                modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
            )
        }
        if (ui.customVariants.isNotEmpty()) {
            item { VariantSectionLabel("Your variants", ui.customVariants.size) }
            if (custom.isEmpty()) item { Text("No saved variants match.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp) }
            items(custom, key = { it.variant.id }) { entry ->
                VariantCard(
                    name = entry.variant.name,
                    description = "${entry.variant.board.width}×${entry.variant.board.height} · ${entry.variant.pieceTypes.size} pieces",
                    active = ui.state?.variant?.id == entry.variant.id,
                    onPlay = { model.newCustomGame(entry); onPlayed() },
                )
            }
        }
        item { VariantSectionLabel("Built-in variants", ui.templates.size) }
        if (templates.isEmpty()) item { Text("No built-in variants match.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp) }
        items(templates, key = { it.id }) { template ->
            VariantCard(
                name = template.name,
                description = template.description,
                active = ui.state?.variant?.id == template.id,
                onPlay = { model.newGame(template.id); onPlayed() },
            )
        }
    }
}

@Composable
private fun VariantSectionLabel(label: String, count: Int) {
    Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 3.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label.uppercase(), color = MaterialTheme.colorScheme.onSurfaceVariant, fontFamily = MedeoSans, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = androidx.compose.ui.unit.TextUnit.Unspecified, modifier = Modifier.weight(1f))
        Text(count.toString(), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f), fontFamily = JetBrainsMono, fontSize = 10.sp)
    }
}

@Composable
private fun VariantCard(
    name: String,
    description: String,
    active: Boolean,
    onPlay: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = .12f) else Color.Transparent)
            .clickable(onClick = onPlay)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 1)
            if (description.isNotBlank()) Text(description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
        }
        if (active) {
            Box(Modifier.background(MaterialTheme.colorScheme.primary).padding(horizontal = 7.dp, vertical = 2.dp)) {
                Text("ACTIVE", color = MaterialTheme.colorScheme.onPrimary, fontFamily = MedeoPixel, fontSize = 9.sp)
            }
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
    var initializedPlacements by remember { mutableStateOf(false) }
    var placementsEdited by remember { mutableStateOf(false) }
    var placementTeam by remember { mutableStateOf("white") }

    fun resetPlacements() {
        fun playable(x: Int, y: Int) = terrain[x to y] != "wall" && terrain[x to y] != "void"
        fun place(x: Int, y: Int, piece: String, team: String) {
            if (playable(x, y)) placements[x to y] = piece to team
        }
        placements.clear()
        val back = listOf("rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook")
        if (width >= 8 && height >= 2) {
            back.take(width).forEachIndexed { x, id ->
                place(x, 0, id, "black")
                place(x, height - 1, id, "white")
            }
            for (x in 0 until width) {
                place(x, 1, "pawn", "black")
                place(x, height - 2, "pawn", "white")
            }
        } else {
            place(width / 2, 0, "king", "black")
            place(width / 2, height - 1, "king", "white")
        }
    }

    LaunchedEffect(width, height) {
        if (!initializedPlacements || !placementsEdited) {
            resetPlacements()
            initializedPlacements = true
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Variant Maker", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
        OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Name") }, shape = RoundedCornerShape(0.dp), modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = description, onValueChange = { description = it }, label = { Text("Description") }, shape = RoundedCornerShape(0.dp), modifier = Modifier.fillMaxWidth())

        DimensionStepper("Width", width, { width = it }, 4..12)
        DimensionStepper("Height", height, { height = it }, 4..12)

        Text("Pieces", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        makerPresets.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { piece ->
                    PixelChoice(
                        label = piece.name,
                        selected = enabledPieces[piece.id] == true,
                        onClick = { enabledPieces[piece.id] = enabledPieces[piece.id] != true },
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
                PixelChoice(
                    label = kind.replaceFirstChar { it.uppercase() },
                    selected = editorMode == "terrain" && terrainMode == kind,
                    onClick = {
                        editorMode = "terrain"
                        terrainMode = kind
                    },
                )
            }
            PixelChoice(label = "Erase", selected = editorMode == "erase", onClick = { editorMode = "erase" })
        }

        Text("Placement", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PixelChoice(label = "White", selected = placementTeam == "white" && editorMode == "placement", onClick = { placementTeam = "white"; editorMode = "placement" })
            PixelChoice(label = "Black", selected = placementTeam == "black" && editorMode == "placement", onClick = { placementTeam = "black"; editorMode = "placement" })
            TextButton(onClick = {
                resetPlacements()
                placementsEdited = false
            }) { Text("Reset army") }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            makerPresets.filter { enabledPieces[it.id] == true }.forEach { piece ->
                PixelChoice(
                    label = piece.symbol,
                    selected = placementPiece == piece.id && editorMode == "placement",
                    onClick = { placementPiece = piece.id; editorMode = "placement" },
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
            onPlacementEdit = { placementsEdited = true },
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
private fun PixelChoice(label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier
            .pixelPanel(
                if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                pixelEdge(),
                pixelShadow(),
                shadowSize = 2.dp,
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, fontFamily = MedeoPixel, fontSize = 10.sp, maxLines = 1)
    }
}

@Composable
private fun RuleChips(values: List<String>, selected: MutableMap<String, Boolean>) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        values.chunked(3).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { value ->
                    PixelChoice(
                        label = value,
                        selected = selected[value] == true,
                        onClick = { selected[value] = selected[value] != true },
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
    onPlacementEdit: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .aspectRatio(width.toFloat() / height.toFloat())
            .pixelPanel(Color.Transparent, pixelEdge(), pixelShadow(), shadowSize = 4.dp),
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
                                    onPlacementEdit()
                                } else {
                                    when (editorMode) {
                                        "erase" -> terrain.remove(key)
                                        "terrain" -> terrain[key] = terrainMode
                                        else -> if (terrain[key] != "wall" && terrain[key] != "void") {
                                            placements[key] = placementPiece to placementTeam
                                            onPlacementEdit()
                                        }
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
        val blocked = terrain[position] == "wall" || terrain[position] == "void"
        if (x in 0 until width && y in 0 until height && enabledPieces[typeId] == true && !blocked) {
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
private fun LearnScreen(padding: PaddingValues, model: GameViewModel, ui: GameUiState, onPlay: () -> Unit, onMaker: () -> Unit) {
    val state = ui.state
    var learnTab by remember { mutableStateOf("overview") }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (state == null) {
            Text("Loading rulebook…", modifier = Modifier.padding(top = 80.dp), textAlign = TextAlign.Center)
            return@Column
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(state.variant.name, fontFamily = MedeoPixel, fontSize = 22.sp, maxLines = 1)
                Text(
                    "${state.variant.board.width}×${state.variant.board.height} · ${state.pieceTypes.size} pieces · ${state.variant.teams.size} armies",
                    fontFamily = JetBrainsMono,
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            WebButton("Maker", onMaker, compact = true, icon = WebIconKind.MAKER)
            Spacer(Modifier.size(8.dp))
            WebButton("Play", onPlay, compact = true, icon = WebIconKind.PLAY)
        }

        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            listOf("overview" to "Overview", "pieces" to "Pieces", "tactics" to "Tactics", "modes" to "Modes").forEach { (id, label) ->
                PixelChoice(label, learnTab == id, { learnTab = id })
            }
        }

        when (learnTab) {
            "overview" -> {
                LearnPanel("Armies", state.variant.teams.mapIndexed { index, team ->
                    "${index + 1}. ${team.name} — moves ${team.forward}, ${state.variant.setup.count { it.team == team.id }} pieces"
                }.joinToString("\n"))
                Text("Starting position", fontFamily = MedeoPixel, fontSize = 15.sp)
                GoonBoard(
                    state = state,
                    selected = ui.selected,
                    legalMoves = ui.legalMoves,
                    onSquareClick = model::selectSquare,
                    onSquareDrop = model::dropPiece,
                    turnView = ui.turnView,
                )
                val rules = state.variant.rules.orEmpty()
                if (rules.isNotEmpty()) LearnPanel("Special rules", rules.joinToString("\n") { ruleCopy(it) })
                val terrain = state.variant.board.tiles.flatten().groupingBy { it.terrain }.eachCount().filterKeys { it != "normal" }
                if (terrain.isNotEmpty()) LearnPanel("Terrain", terrain.entries.joinToString("\n") { (kind, count) -> "${kind.replaceFirstChar { it.uppercase() }} — $count square${if (count == 1) "" else "s"}" })
                LearnPanel("Winning", state.variant.winConditions.joinToString("\n") { winCopy(it.kind) })
            }
            "pieces" -> {
                state.pieceTypes.values.forEach { piece ->
                    val teamIndex = state.variant.setup.indexOfFirst { it.typeId == piece.id }.let { index ->
                        if (index < 0) 0 else state.variant.teams.indexOfFirst { it.id == state.variant.setup[index].team }.coerceAtLeast(0)
                    }
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .pixelPanel(MaterialTheme.colorScheme.surface, pixelEdge(), pixelShadow(), shadowSize = 4.dp)
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        GoonPiece(piece, teamIndex, 42.dp)
                        Column(Modifier.weight(1f)) {
                            Text(piece.name, fontFamily = MedeoPixel, fontSize = 14.sp)
                            Text("Symbol ${piece.symbol} · value ${piece.value}", fontFamily = JetBrainsMono, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(pieceDescription(piece), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            "tactics" -> {
                LearnPanel("Tactics trainer", "Use the current board as a tactical sandbox: look for checks, captures, terrain escapes, pocket drops and alternate win-condition threats. The fully scored puzzle trainer from the website is not reproduced here yet.")
                GoonBoard(
                    state = state,
                    selected = ui.selected,
                    legalMoves = ui.legalMoves,
                    onSquareClick = model::selectSquare,
                    onSquareDrop = model::dropPiece,
                    turnView = ui.turnView,
                )
            }
            else -> {
                ui.templates.forEach { template ->
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .pixelPanel(MaterialTheme.colorScheme.surface, pixelEdge(), pixelShadow(), shadowSize = 3.dp)
                            .padding(10.dp),
                    ) {
                        Text(template.name, fontFamily = MedeoPixel, fontSize = 13.sp)
                        Text(template.description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

private fun ruleCopy(rule: String): String = when (rule) {
    "atomic" -> "Atomic — captures explode the surrounding squares."
    "crazyhouse" -> "Crazyhouse — captured pieces join the capturer's pocket and can be dropped back."
    "forcedCapture" -> "Forced capture — a capture must be played when one is available."
    "noCheck" -> "No check — check and checkmate pressure are disabled."
    "noCastle" -> "No castling — royal pieces cannot castle."
    "predator" -> "Predator — a hunting piece consumes the opposing army."
    "loyalty" -> "Loyalty — pieces can change allegiance under the variant rules."
    "hypergamy" -> "Hypergamy — pieces promote by capturing stronger pieces."
    "spinning" -> "Spinning — pieces rotate continuously and act in their current orientation."
    "turning" -> "Turning — pieces rotate after moving."
    "puppet" -> "Puppet — pieces may be controlled indirectly."
    else -> rule
}

private fun winCopy(kind: String): String = when (kind) {
    "checkmate" -> "Checkmate — trap the royal piece."
    "kingCapture" -> "King capture — taking the royal piece wins."
    "elimination" -> "Elimination — capture the entire army."
    "points" -> "Points — reach the variant's score target."
    "center" -> "Center — bring the royal piece to the central hill."
    "threeCheck" -> "Three-check — give check three times."
    "antichess" -> "Antichess — lose your pieces or leave yourself without a move."
    "race" -> "Race — reach the far rank first."
    "predator" -> "Predator — hunt or deplete the prey army."
    else -> kind
}

private fun pieceDescription(piece: PieceType): String {
    val traits = buildList {
        if (piece.flags.royal) add("royal")
        if (piece.flags.dice) add("dice-driven")
        if (piece.flags.random) add("randomized")
        if (piece.flags.predator) add("predator")
        if (piece.flags.mustCapture) add("must capture")
        if (piece.flags.uncapturable) add("uncapturable")
        if (piece.flags.jump) add("jumping movement")
    }
    return if (traits.isEmpty()) "Movement and effects are defined by this variant and evaluated by the exact rules engine." else traits.joinToString(" · ")
}

@Composable
private fun LearnPanel(title: String, body: String) {
    Column(
        Modifier
            .fillMaxWidth()
            .pixelPanel(MaterialTheme.colorScheme.surface, pixelEdge(), pixelShadow(), shadowSize = 4.dp)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(title, fontFamily = MedeoPixel, fontSize = 15.sp)
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
