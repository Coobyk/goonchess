package com.coobyk.goonchess

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import kotlin.random.Random

private const val STATE_KEY = "goonchess.currentState"
private const val CUSTOM_KEY = "goonchess.customVariants"
private const val BOT_KEY = "goonchess.botLevel"

enum class BotLevel(val label: String) {
    OFF("Two players"),
    CASUAL("Casual bot"),
    NORMAL("Normal bot"),
    STRONG("Strong bot");

    val engineName: String get() = name.lowercase()
}

data class CustomVariantEntry(val variant: Variant, val rawJson: String)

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
)

class GameViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = application.getSharedPreferences("goonchess", Context.MODE_PRIVATE)
    private val engine = GoonJsEngine(application)
    private val _ui = MutableStateFlow(GameUiState())
    val ui: StateFlow<GameUiState> = _ui.asStateFlow()
    private val undoStates = mutableListOf<String>()
    private val redoStates = mutableListOf<String>()
    private var botJob: Job? = null
    private var botToken = 0L

    init {
        val savedLevel = prefs.getString(BOT_KEY, null)
            ?.let { runCatching { BotLevel.valueOf(it) }.getOrNull() }
            ?: BotLevel.OFF
        _ui.update { it.copy(botLevel = savedLevel) }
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
                    _ui.update {
                        it.copy(
                            loading = false,
                            stateJson = saved,
                            state = decoded,
                            canUndo = false,
                        canRedo = false,
                        )
                    }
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
                _ui.update {
                    it.copy(
                        loading = false,
                        stateJson = result.stateJson,
                        state = result.state,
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
                _ui.update {
                    it.copy(
                        stateJson = result.stateJson,
                        state = result.state,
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
                if (pieceId == null || instance == null || instance.team != controlledTeamId(state)) {
                    clearSelection()
                    return@runCatching
                }

                var workingJson = stateJson
                var workingState = state
                val pieceType = workingState.pieceTypes[instance.typeId]
                if (pieceType?.flags?.dice == true) {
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
                val raw = JSONObject(move.rawJson)
                val promotion = promotionTypeId ?: choices.firstOrNull()
                if (promotion != null) raw.put("promotionTypeId", promotion)
                val result = engine.applyMove(stateJson, raw.toString())
                undoStates.add(result.stateJson)
                _ui.update {
                    it.copy(
                        stateJson = result.stateJson,
                        state = result.state,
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
        val initialJson = undoStates.firstOrNull() ?: return
        botToken += 1
        val initial = engine.decodeState(initialJson)
        redoStates.clear()
        undoStates.clear()
        undoStates.add(initialJson)
        _ui.update {
            it.copy(
                stateJson = initialJson,
                state = initial,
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
        persistState(initialJson)
    }

    fun undo() {
        if (undoStates.size <= 1) return
        botToken += 1
        val undoneJson = undoStates.removeAt(undoStates.lastIndex)
        redoStates.add(undoneJson)
        val restoredJson = undoStates.last()
        val restored = engine.decodeState(restoredJson)
        _ui.update {
            it.copy(
                stateJson = restoredJson,
                state = restored,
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
        val restored = engine.decodeState(redoJson)
        _ui.update {
            it.copy(
                stateJson = redoJson,
                state = restored,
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
        persistState(redoJson)
        scheduleBotIfNeeded()
    }

    fun setBotLevel(level: BotLevel) {
        prefs.edit().putString(BOT_KEY, level.name).apply()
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
