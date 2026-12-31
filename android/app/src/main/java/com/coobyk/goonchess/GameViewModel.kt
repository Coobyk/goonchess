package com.coobyk.goonchess

import android.app.Application
import android.content.Context
import android.media.MediaPlayer
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import kotlin.random.Random

private const val STATE_KEY = "goonchess.currentState"
private const val INITIAL_STATE_KEY = "goonchess.initialState"
private const val CUSTOM_KEY = "goonchess.customVariants"
private const val BOT_KEY = "goonchess.botLevel"
private const val BOT_SUSPENDED_KEY = "goonchess.botSuspended"
private const val THEME_KEY = "goonchess.themeMode"
private const val SOUND_KEY = "goonchess.soundEnabled"
private const val SOUND_PACK_KEY = "goonchess.soundPack"
private const val CLOCK_MINUTES_KEY = "goonchess.clockMinutes"
private const val CLOCK_INCREMENT_KEY = "goonchess.clockIncrement"
private const val CLOCK_STATE_KEY = "goonchess.clockState"

enum class BotLevel(val label: String) {
    OFF("Two players"),
    CASUAL("Casual bot"),
    NORMAL("Normal bot"),
    STRONG("Strong bot");

    val engineName: String get() = name.lowercase()
}

data class CustomVariantEntry(val variant: Variant, val rawJson: String)

data class ClockSnapshot(val times: Map<String, Long>, val lastMoveAt: Long? = null, val running: Boolean = false)

data class GameUiState(
    val loading: Boolean = true,
    val templates: List<TemplateInfo> = emptyList(),
    val stateJson: String? = null,
    val state: GameState? = null,
    val check: Boolean = false,
    val selected: Vec? = null,
    val legalMoves: List<UiMove> = emptyList(),
    val selectedPocketType: String? = null,
    val pendingPromotion: UiMove? = null,
    val botLevel: BotLevel = BotLevel.OFF,
    val botThinking: Boolean = false,
    val error: String? = null,
    val customVariants: List<CustomVariantEntry> = emptyList(),
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    val fullMoveHistory: List<MoveRecord> = emptyList(),
    val turnView: Int = 0,
    val themeMode: Int = 0,
    val soundEnabled: Boolean = true,
    val soundPack: String = "wooden",
    val clockMinutes: Int = 0,
    val clockIncrement: Int = 0,
    val clockTimes: Map<String, Long> = emptyMap(),
    val clockLastMoveAt: Long? = null,
    val clockRunning: Boolean = false,
    val clockNow: Long = 0L,
)

class GameViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = application.getSharedPreferences("goonchess", Context.MODE_PRIVATE)
    private val engine = GoonJsEngine(application)
    private val _ui = MutableStateFlow(GameUiState())
    val ui: StateFlow<GameUiState> = _ui.asStateFlow()
    private val undoStates = mutableListOf<String>()
    private val redoStates = mutableListOf<String>()
    private val undoClocks = mutableListOf<ClockSnapshot>()
    private val redoClocks = mutableListOf<ClockSnapshot>()
    private var botJob: Job? = null
    private var botToken = 0L

    init {
        val savedLevel = prefs.getString(BOT_KEY, null)
            ?.let { runCatching { BotLevel.valueOf(it) }.getOrNull() }
            ?: BotLevel.OFF
        _ui.update {
            it.copy(
                botLevel = savedLevel,
                themeMode = prefs.getInt(THEME_KEY, 2),
                soundEnabled = prefs.getBoolean(SOUND_KEY, true),
                soundPack = prefs.getString(SOUND_PACK_KEY, "wooden") ?: "wooden",
                clockMinutes = prefs.getInt(CLOCK_MINUTES_KEY, 0),
                clockIncrement = prefs.getInt(CLOCK_INCREMENT_KEY, 0),
            )
        }
        viewModelScope.launch {
            while (true) {
                delay(250)
                tickClock()
            }
        }
        viewModelScope.launch {
            runCatching {
                val templates = engine.templates()
                _ui.update { it.copy(templates = templates) }
                loadCustomVariants()
                val saved = prefs.getString(STATE_KEY, null)
                if (saved != null) {
                    val decoded = engine.decodeState(saved)
                    undoStates.clear()
                    undoStates.add(saved)
                    loadClockSnapshot(decoded.variant)?.let { snapshot ->
                        undoClocks.clear()
                        redoClocks.clear()
                        undoClocks.add(snapshot)
                        applyClockSnapshot(snapshot, resumeFromNow = false)
                    } ?: resetClocks(decoded.variant)
                    if (prefs.getString(INITIAL_STATE_KEY, null) == null) {
                        runCatching { JSONObject(saved).getJSONObject("variant").toString() }.getOrNull()?.let { variantJson ->
                            runCatching { engine.createCustomGame(variantJson) }.getOrNull()?.let { initial ->
                                prefs.edit().putString(INITIAL_STATE_KEY, initial.stateJson).apply()
                            }
                        }
                    }
                    _ui.update {
                        it.copy(
                            loading = false,
                            stateJson = saved,
                            state = decoded,
                            fullMoveHistory = decoded.moveHistory,
                            canUndo = false,
                            canRedo = false,
                        )
                    }
                    if (!prefs.getBoolean(BOT_SUSPENDED_KEY, false)) scheduleBotIfNeeded()
                } else {
                    newGame(templates.firstOrNull { template -> template.id == "classic" }?.id ?: templates.first().id)
                }
            }.onFailure { error ->
                _ui.update { it.copy(loading = false, error = error.message ?: "Unable to start the rules engine") }
            }
        }
    }

    fun newGame(templateId: String) {
        viewModelScope.launch {
            runCatching {
                botToken += 1
                val result = engine.createGame(templateId)
                undoStates.clear()
                redoStates.clear()
                undoStates.add(result.stateJson)
                resetClocks(result.state.variant)
                _ui.update {
                    it.copy(
                        loading = false,
                        stateJson = result.stateJson,
                        state = result.state,
                        fullMoveHistory = result.state.moveHistory,
                        check = result.check,
                        selected = null,
                        legalMoves = emptyList(),
                        selectedPocketType = null,
                        pendingPromotion = null,
                        canUndo = false,
                        canRedo = false,
                        error = null,
                    )
                }
                prefs.edit().putString(INITIAL_STATE_KEY, result.stateJson).putBoolean(BOT_SUSPENDED_KEY, false).apply()
                persistState(result.stateJson)
                scheduleBotIfNeeded()
            }.onFailure(::showError)
        }
    }

    fun newCustomGame(rawJson: String) {
        runCatching {
            val normalized = JSONObject(rawJson).toString()
            newCustomGame(CustomVariantEntry(engine.decodeVariant(normalized), normalized))
        }.onFailure(::showError)
    }

    fun newCustomGame(entry: CustomVariantEntry) {
        viewModelScope.launch {
            runCatching {
                botToken += 1
                val result = engine.createCustomGame(entry.rawJson)
                undoStates.clear()
                redoStates.clear()
                undoStates.add(result.stateJson)
                resetClocks(result.state.variant)
                _ui.update {
                    it.copy(
                        stateJson = result.stateJson,
                        state = result.state,
                        fullMoveHistory = result.state.moveHistory,
                        check = result.check,
                        selected = null,
                        legalMoves = emptyList(),
                        selectedPocketType = null,
                        pendingPromotion = null,
                        canUndo = false,
                        canRedo = false,
                        error = null,
                    )
                }
                prefs.edit().putString(INITIAL_STATE_KEY, result.stateJson).putBoolean(BOT_SUSPENDED_KEY, false).apply()
                persistState(result.stateJson)
                scheduleBotIfNeeded()
            }.onFailure(::showError)
        }
    }

    fun selectSquare(x: Int, y: Int) {
        val snapshot = _ui.value
        val state = snapshot.state ?: return
        val stateJson = snapshot.stateJson ?: return
        if (state.winner != null || snapshot.botThinking) return
        viewModelScope.launch {
            runCatching {
                val target = Vec(x, y)
                val pocketType = snapshot.selectedPocketType
                if (pocketType != null) {
                    snapshot.legalMoves.firstOrNull { it.move.finalTo == target }?.let(::perform)
                        ?: clearSelection()
                    return@runCatching
                }
                if (snapshot.selected != null) {
                    snapshot.legalMoves.firstOrNull { it.move.finalTo == target }?.let { move ->
                        perform(move)
                        return@runCatching
                    }
                }
                val pieceId = state.board.getOrNull(y)?.getOrNull(x)
                val instance = pieceId?.let(state.pieces::get)
                val controlled = controlledTeamId(state)
                val controlsOccupant = pieceId != null && instance != null && instance.team == controlled
                val limbo = state.pieces.values.firstOrNull { it.team == controlled && it.displaced == target }
                if (!controlsOccupant && limbo == null) {
                    clearSelection()
                    return@runCatching
                }

                var workingJson = stateJson
                var workingState = state
                val pieceType = workingState.pieceTypes[instance?.typeId]
                if (controlsOccupant && pieceType?.flags?.dice == true) {
                    val rolled = engine.rollDice(workingJson, pieceId)
                    workingJson = rolled.stateJson
                    workingState = rolled.state
                    _ui.update { it.copy(stateJson = workingJson, state = workingState) }
                    persistState(workingJson)
                }
                val moves = engine.legalMoves(workingJson, x, y)
                _ui.update {
                    it.copy(
                        selected = target,
                        legalMoves = moves,
                        selectedPocketType = null,
                        pendingPromotion = null,
                        error = null,
                    )
                }
            }.onFailure(::showError)
        }
    }


    fun dropPiece(fromX: Int, fromY: Int, toX: Int, toY: Int) {
        val snapshot = _ui.value
        val state = snapshot.state ?: return
        val stateJson = snapshot.stateJson ?: return
        if (state.winner != null || snapshot.botThinking) return
        viewModelScope.launch {
            runCatching {
                val origin = Vec(fromX, fromY)
                val target = Vec(toX, toY)
                val pieceId = state.board.getOrNull(fromY)?.getOrNull(fromX)
                val instance = pieceId?.let(state.pieces::get)
                val controlled = controlledTeamId(state)
                val controlsOccupant = pieceId != null && instance != null && instance.team == controlled
                val limbo = state.pieces.values.firstOrNull { it.team == controlled && it.displaced == origin }
                if (!controlsOccupant && limbo == null) {
                    clearSelection()
                    return@runCatching
                }

                var workingJson = stateJson
                var workingState = state
                var rolledDice = false
                val pieceType = workingState.pieceTypes[instance?.typeId]
                if (controlsOccupant && pieceType?.flags?.dice == true) {
                    val rolled = engine.rollDice(workingJson, pieceId)
                    workingJson = rolled.stateJson
                    workingState = rolled.state
                    rolledDice = true
                    _ui.update { it.copy(stateJson = workingJson, state = workingState) }
                    persistState(workingJson)
                }

                val moves = if (!rolledDice && snapshot.selected == origin) {
                    snapshot.legalMoves
                } else {
                    engine.legalMoves(workingJson, fromX, fromY)
                }
                val move = moves.firstOrNull { it.move.finalTo == target }
                if (move != null) {
                    perform(move)
                } else {
                    _ui.update {
                        it.copy(
                            selected = origin,
                            legalMoves = moves,
                            selectedPocketType = null,
                            pendingPromotion = null,
                            error = null,
                        )
                    }
                }
            }.onFailure(::showError)
        }
    }

    fun selectPocket(typeId: String) {
        val snapshot = _ui.value
        val state = snapshot.state ?: return
        val stateJson = snapshot.stateJson ?: return
        if (state.winner != null || snapshot.botThinking) return
        viewModelScope.launch {
            runCatching {
                if (snapshot.selectedPocketType == typeId) {
                    clearSelection()
                    return@runCatching
                }
                val moves = engine.dropMoves(stateJson, typeId)
                _ui.update {
                    it.copy(
                        selectedPocketType = typeId,
                        selected = Vec(-1, -1),
                        legalMoves = moves,
                        pendingPromotion = null,
                        error = null,
                    )
                }
            }.onFailure(::showError)
        }
    }

    fun passIfStaggered() {
        val stateJson = _ui.value.stateJson ?: return
        viewModelScope.launch {
            runCatching {
                engine.passMove(stateJson)?.let { raw ->
                    perform(UiMove(Move(from = Vec(0, 0), to = Vec(0, 0), finalTo = Vec(0, 0), pieceId = "pass"), raw))
                }
            }.onFailure(::showError)
        }
    }

    fun perform(move: UiMove, promotionTypeId: String? = null) {
        val snapshot = _ui.value
        val stateJson = snapshot.stateJson ?: return
        if (snapshot.state?.winner != null) return
        val choices = move.move.promotionOptions.orEmpty()
        if (choices.size > 1 && promotionTypeId == null) {
            _ui.update {
                it.copy(pendingPromotion = move, selected = null, legalMoves = emptyList())
            }
            return
        }
        viewModelScope.launch {
            runCatching {
                botToken += 1
                if (clockExpired(snapshot, System.currentTimeMillis())) {
                    tickClock()
                    return@runCatching
                }
                val raw = JSONObject(move.rawJson)
                val promotion = promotionTypeId ?: choices.firstOrNull()
                if (promotion != null) raw.put("promotionTypeId", promotion)
                val result = engine.applyMove(stateJson, raw.toString())
                if (clockExpired(snapshot, System.currentTimeMillis())) {
                    tickClock()
                    return@runCatching
                }
                undoStates.add(result.stateJson)
                redoStates.clear()
                redoClocks.clear()
                _ui.update {
                    it.copy(
                        stateJson = result.stateJson,
                        state = result.state,
                        fullMoveHistory = result.state.moveHistory,
                        check = result.check,
                        selected = null,
                        legalMoves = emptyList(),
                        selectedPocketType = null,
                        pendingPromotion = null,
                        botThinking = false,
                        canUndo = undoStates.size > 1,
                        canRedo = false,
                        error = null,
                    )
                }
                val sound = when {
                    promotion != null -> "promote"
                    !raw.isNull("capturedId") -> "capture"
                    else -> "move"
                }
                settleClock(snapshot.state?.turn, System.currentTimeMillis())
                playSound(sound)
                if (result.state.winner != null) playSound(if (result.state.winner == "draw") "draw" else "win")
                prefs.edit().putBoolean(BOT_SUSPENDED_KEY, false).apply()
                persistState(result.stateJson)
                scheduleBotIfNeeded()
            }.onFailure(::showError)
        }
    }

    fun choosePromotion(typeId: String) {
        val move = _ui.value.pendingPromotion ?: return
        _ui.update { it.copy(pendingPromotion = null) }
        perform(move, typeId)
    }

    fun cancelPromotion() {
        _ui.update { it.copy(pendingPromotion = null) }
    }

    fun restart() {
        val initialJson = prefs.getString(INITIAL_STATE_KEY, null) ?: undoStates.firstOrNull() ?: return
        botToken += 1
        val initial = engine.decodeState(initialJson)
        redoStates.clear()
        undoStates.clear()
        undoStates.add(initialJson)
        resetClocks(initial.variant)
        _ui.update {
            it.copy(
                stateJson = initialJson,
                state = initial,
                fullMoveHistory = initial.moveHistory,
                check = false,
                selected = null,
                legalMoves = emptyList(),
                selectedPocketType = null,
                pendingPromotion = null,
                botThinking = false,
                canUndo = false,
                canRedo = false,
            )
        }
        prefs.edit().putBoolean(BOT_SUSPENDED_KEY, false).apply()
        persistState(initialJson)
    }

    fun undo() {
        if (undoStates.size <= 1) return
        botToken += 1
        val undoneJson = undoStates.removeAt(undoStates.lastIndex)
        redoStates.add(undoneJson)
        if (undoClocks.isNotEmpty()) redoClocks.add(undoClocks.removeAt(undoClocks.lastIndex))
        val restoredJson = undoStates.last()
        undoClocks.lastOrNull()?.let(::applyClockSnapshot)
        val restored = engine.decodeState(restoredJson)
        val suspended = _ui.value.botLevel != BotLevel.OFF && botTeamId(restored) == restored.turn
        prefs.edit().putBoolean(BOT_SUSPENDED_KEY, suspended).apply()
        _ui.update {
            it.copy(
                stateJson = restoredJson,
                state = restored,
                fullMoveHistory = fullHistoryFor(restored),
                check = false,
                selected = null,
                legalMoves = emptyList(),
                selectedPocketType = null,
                pendingPromotion = null,
                botThinking = false,
                canUndo = undoStates.size > 1,
                canRedo = true,
            )
        }
        persistState(restoredJson)
    }

    fun redo() {
        if (redoStates.isEmpty()) return
        val redoJson = redoStates.removeAt(redoStates.lastIndex)
        botToken += 1
        undoStates.add(redoJson)
        if (redoClocks.isNotEmpty()) {
            val clock = redoClocks.removeAt(redoClocks.lastIndex)
            undoClocks.add(clock)
            applyClockSnapshot(clock)
        }
        val restored = engine.decodeState(redoJson)
        _ui.update {
            it.copy(
                stateJson = redoJson,
                state = restored,
                fullMoveHistory = fullHistoryFor(restored),
                check = false,
                selected = null,
                legalMoves = emptyList(),
                selectedPocketType = null,
                pendingPromotion = null,
                botThinking = false,
                canUndo = true,
                canRedo = redoStates.isNotEmpty(),
            )
        }
        prefs.edit().putBoolean(BOT_SUSPENDED_KEY, false).apply()
        persistState(redoJson)
        scheduleBotIfNeeded()
    }


    fun jumpToPly(ply: Int) {
        if (undoStates.isEmpty()) return
        val futureStates = redoStates.asReversed().toList()
        val fullStates = undoStates.toList() + futureStates
        if (ply !in fullStates.indices || ply == undoStates.size - 1) return

        botToken += 1
        val futureClocks = redoClocks.asReversed().toList()
        val fullClocks = undoClocks.toList() + futureClocks
        val clocksAligned = fullClocks.size == fullStates.size

        undoStates.clear()
        undoStates.addAll(fullStates.take(ply + 1))
        redoStates.clear()
        redoStates.addAll(fullStates.drop(ply + 1).asReversed())
        if (clocksAligned) {
            undoClocks.clear()
            undoClocks.addAll(fullClocks.take(ply + 1))
            redoClocks.clear()
            redoClocks.addAll(fullClocks.drop(ply + 1).asReversed())
            undoClocks.lastOrNull()?.let(::applyClockSnapshot)
        }

        val restoredJson = undoStates.last()
        val restored = engine.decodeState(restoredJson)
        val latest = runCatching { engine.decodeState(fullStates.last()).moveHistory }.getOrElse { restored.moveHistory }
        val suspended = _ui.value.botLevel != BotLevel.OFF && botTeamId(restored) == restored.turn
        prefs.edit().putBoolean(BOT_SUSPENDED_KEY, suspended).apply()
        _ui.update {
            it.copy(
                stateJson = restoredJson,
                state = restored,
                fullMoveHistory = latest,
                check = false,
                selected = null,
                legalMoves = emptyList(),
                selectedPocketType = null,
                pendingPromotion = null,
                botThinking = false,
                canUndo = ply > 0,
                canRedo = ply < fullStates.lastIndex,
            )
        }
        persistState(restoredJson)
        if (ply == fullStates.lastIndex) {
            prefs.edit().putBoolean(BOT_SUSPENDED_KEY, false).apply()
            scheduleBotIfNeeded()
        }
    }

    private fun fullHistoryFor(fallback: GameState): List<MoveRecord> {
        val latestJson = redoStates.firstOrNull() ?: return fallback.moveHistory
        return runCatching { engine.decodeState(latestJson).moveHistory }.getOrElse { fallback.moveHistory }
    }

    private fun initialClockSnapshot(variant: Variant): ClockSnapshot {
        val total = _ui.value.clockMinutes * 60_000L
        return ClockSnapshot(variant.teams.associate { it.id to total })
    }

    private fun resetClocks(variant: Variant) {
        val initial = initialClockSnapshot(variant)
        undoClocks.clear()
        redoClocks.clear()
        undoClocks.add(initial)
        applyClockSnapshot(initial)
    }

    private fun applyClockSnapshot(snapshot: ClockSnapshot, resumeFromNow: Boolean = true) {
        val now = System.currentTimeMillis()
        val effective = if (resumeFromNow && snapshot.running) snapshot.copy(lastMoveAt = now) else snapshot
        _ui.update {
            it.copy(
                clockTimes = effective.times,
                clockLastMoveAt = effective.lastMoveAt,
                clockRunning = effective.running,
                clockNow = now,
            )
        }
        persistClockSnapshot(effective)
    }

    private fun persistClockSnapshot(snapshot: ClockSnapshot) {
        val times = JSONObject()
        snapshot.times.forEach { (team, time) -> times.put(team, time) }
        val raw = JSONObject()
            .put("times", times)
            .put("lastMoveAt", snapshot.lastMoveAt ?: JSONObject.NULL)
            .put("running", snapshot.running)
            .toString()
        prefs.edit().putString(CLOCK_STATE_KEY, raw).apply()
    }

    private fun loadClockSnapshot(variant: Variant): ClockSnapshot? {
        val raw = prefs.getString(CLOCK_STATE_KEY, null) ?: return null
        return runCatching {
            val data = JSONObject(raw)
            val savedTimes = data.getJSONObject("times")
            val times = variant.teams.associate { team -> team.id to savedTimes.optLong(team.id, 0L) }
            ClockSnapshot(
                times = times,
                lastMoveAt = if (data.isNull("lastMoveAt")) null else data.getLong("lastMoveAt"),
                running = data.optBoolean("running", false),
            )
        }.getOrNull()
    }

    private fun clockExpired(snapshot: GameUiState, now: Long): Boolean {
        val state = snapshot.state ?: return false
        val lastMoveAt = snapshot.clockLastMoveAt ?: return false
        if (snapshot.clockMinutes <= 0 || !snapshot.clockRunning || state.winner != null) return false
        val remaining = (snapshot.clockTimes[state.turn] ?: 0L) - (now - lastMoveAt)
        return remaining <= 0L
    }

    private fun settleClock(mover: String?, now: Long) {
        if (mover == null) return
        val ui = _ui.value
        val times = ui.clockTimes.toMutableMap()
        if (ui.clockMinutes <= 0 || times.isEmpty()) return
        if (ui.clockRunning && ui.clockLastMoveAt != null) {
            times[mover] = ((times[mover] ?: 0L) - (now - ui.clockLastMoveAt)).coerceAtLeast(0L)
        }
        times[mover] = (times[mover] ?: 0L) + ui.clockIncrement * 1000L
        val next = ClockSnapshot(times, now, true)
        undoClocks.add(next)
        applyClockSnapshot(next)
    }

    suspend fun exportGcn(): String? {
        val stateJson = _ui.value.stateJson ?: return null
        return runCatching { engine.exportGcn(stateJson) }.getOrNull()
    }

    fun setClock(minutes: Int, increment: Int) {
        prefs.edit().putInt(CLOCK_MINUTES_KEY, minutes).putInt(CLOCK_INCREMENT_KEY, increment).apply()
        _ui.update { it.copy(clockMinutes = minutes, clockIncrement = increment) }
        _ui.value.state?.variant?.let(::resetClocks)
    }

    private fun tickClock() {
        val ui = _ui.value
        val state = ui.state ?: return
        if (ui.clockMinutes <= 0) return
        if (!ui.clockRunning || ui.clockLastMoveAt == null || state.winner != null) return
        val now = System.currentTimeMillis()
        val turn = state.turn
        val left = (ui.clockTimes[turn] ?: 0L) - (now - ui.clockLastMoveAt)
        if (left <= 0L) {
            val order = state.variant.teams.map { it.id }
            val winner = order.getOrNull((order.indexOf(turn) + 1) % order.size)
            val times = ui.clockTimes.toMutableMap()
            times[turn] = 0L
            applyClockSnapshot(ClockSnapshot(times, null, false))
            val finishedJson = ui.stateJson?.let { raw ->
                JSONObject(raw)
                    .put("winner", winner ?: JSONObject.NULL)
                    .put("status", "timeout")
                    .toString()
            }
            _ui.update {
                it.copy(
                    stateJson = finishedJson ?: it.stateJson,
                    state = state.copy(winner = winner, status = "timeout"),
                    clockTimes = times,
                    clockRunning = false,
                    clockLastMoveAt = null,
                    clockNow = now,
                )
            }
            finishedJson?.let(::persistState)
            playSound("win")
        } else {
            _ui.update { it.copy(clockNow = now) }
        }
    }


    fun toggleSound() {
        val enabled = !_ui.value.soundEnabled
        prefs.edit().putBoolean(SOUND_KEY, enabled).apply()
        _ui.update { it.copy(soundEnabled = enabled) }
    }

    fun setSoundPack(pack: String) {
        prefs.edit().putString(SOUND_PACK_KEY, pack).apply()
        _ui.update { it.copy(soundPack = pack) }
        playSound("move")
    }

    private fun playSound(name: String) {
        if (!_ui.value.soundEnabled) return
        runCatching {
            val asset = getApplication<Application>().assets.openFd("sounds/${_ui.value.soundPack}/$name.mp3")
            val player = MediaPlayer()
            player.setDataSource(asset.fileDescriptor, asset.startOffset, asset.length)
            asset.close()
            player.setOnCompletionListener { it.release() }
            player.prepare()
            player.start()
        }
    }

    fun cycleThemeMode() {
        val next = if (_ui.value.themeMode == 2) 1 else 2
        prefs.edit().putInt(THEME_KEY, next).apply()
        _ui.update { it.copy(themeMode = next) }
    }

    fun cycleTurnView() {
        _ui.update { it.copy(turnView = (it.turnView + 1) % 3) }
    }

    fun setBotLevel(level: BotLevel) {
        prefs.edit().putString(BOT_KEY, level.name).putBoolean(BOT_SUSPENDED_KEY, false).apply()
        _ui.update { it.copy(botLevel = level) }
        scheduleBotIfNeeded()
    }

    fun saveCustomVariant(rawJson: String) {
        runCatching {
            val variant = engine.decodeVariant(rawJson)
            val current = _ui.value.customVariants.toMutableList()
            val index = current.indexOfFirst { it.variant.id == variant.id }
            val entry = CustomVariantEntry(variant, JSONObject(rawJson).toString())
            if (index >= 0) current[index] = entry else current.add(entry)
            _ui.update { it.copy(customVariants = current) }
            persistCustomVariants(current)
        }.onFailure(::showError)
    }

    fun deleteCustomVariant(id: String) {
        val current = _ui.value.customVariants.filterNot { it.variant.id == id }
        _ui.update { it.copy(customVariants = current) }
        persistCustomVariants(current)
    }

    suspend fun blankVariant(width: Int, height: Int): String = engine.blankVariant(width, height)

    suspend fun makePiece(specJson: String): String = engine.makePiece(specJson)

    fun controlledTeamId(state: GameState): String {
        if (state.variant.rules?.contains("puppet") != true || state.variant.teams.size < 2) return state.turn
        val index = state.variant.teams.indexOfFirst { it.id == state.turn }
        if (index < 0) return state.turn
        return state.variant.teams[(index + 1) % state.variant.teams.size].id
    }

    fun clearError() {
        _ui.update { it.copy(error = null) }
    }

    private fun clearSelection() {
        _ui.update {
            it.copy(selected = null, legalMoves = emptyList(), selectedPocketType = null)
        }
    }

    private fun botTeamId(state: GameState): String? =
        state.variant.teams.getOrNull(1)?.id

    private fun scheduleBotIfNeeded() {
        val snapshot = _ui.value
        val state = snapshot.state ?: return
        val stateJson = snapshot.stateJson ?: return
        val botTeam = botTeamId(state) ?: return
        if (snapshot.botLevel == BotLevel.OFF || state.winner != null || state.turn != botTeam) return
        botJob?.cancel()
        val token = ++botToken
        val level = snapshot.botLevel.engineName
        val time = when (snapshot.botLevel) {
            BotLevel.CASUAL -> 120
            BotLevel.NORMAL -> 400
            BotLevel.STRONG -> 900
            BotLevel.OFF -> 0
        }
        _ui.update { it.copy(botThinking = true) }
        botJob = viewModelScope.launch {
            runCatching {
                val moveJson = engine.botMove(stateJson, level, Random.nextInt(), time)
                if (botToken != token) return@runCatching
                _ui.update { it.copy(botThinking = false) }
                if (moveJson != null) {
                    perform(UiMove(Move(from = Vec(0, 0), to = Vec(0, 0), finalTo = Vec(0, 0), pieceId = "bot"), moveJson))
                }
            }.onFailure { error ->
                if (botToken == token) {
                    _ui.update { it.copy(botThinking = false, error = error.message) }
                }
            }
        }
    }

    private fun persistState(stateJson: String) {
        prefs.edit().putString(STATE_KEY, stateJson).apply()
    }

    private fun loadCustomVariants() {
        val raw = prefs.getString(CUSTOM_KEY, null) ?: return
        runCatching {
            val array = JSONArray(raw)
            val entries = List(array.length()) { index ->
                val variantJson = array.getString(index)
                CustomVariantEntry(engine.decodeVariant(variantJson), variantJson)
            }
            _ui.update { it.copy(customVariants = entries) }
        }
    }

    private fun persistCustomVariants(entries: List<CustomVariantEntry>) {
        val array = JSONArray()
        entries.forEach { array.put(it.rawJson) }
        prefs.edit().putString(CUSTOM_KEY, array.toString()).apply()
    }

    private fun showError(error: Throwable) {
        _ui.update { it.copy(loading = false, botThinking = false, error = error.message ?: error.toString()) }
    }

    override fun onCleared() {
        botJob?.cancel()
        engine.close()
    }
}
