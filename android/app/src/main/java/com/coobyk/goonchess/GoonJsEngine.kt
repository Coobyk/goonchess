package com.coobyk.goonchess

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class GoonJsEngine(context: Context) {
    private val appContext = context.applicationContext
    private val json = Json { ignoreUnknownKeys = true }
    private val serviceReady = CompletableDeferred<Unit>()
    private val nextMessageId = AtomicInteger(1)
    private val pendingReplies = mutableMapOf<Int, CompletableDeferred<String>>()
    private var serviceMessenger: Messenger? = null

    private val replyMessenger = Messenger(Handler(Looper.getMainLooper()) { message ->
        if (message.what == GoonEngineService.MSG_RESULT) {
            val id = message.arg1
            val continuation = pendingReplies.remove(id)
            if (continuation != null) {
                val error = message.data.getString(GoonEngineService.KEY_ERROR)
                if (error != null) {
                    continuation.completeExceptionally(IllegalStateException(error))
                } else {
                    val result = readResultPayload(message.data)
                    if (result != null) continuation.complete(result)
                    else continuation.completeExceptionally(IllegalStateException("Goonchess engine returned no result"))
                }
            }
        }
        true
    })

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            serviceMessenger = Messenger(service)
            if (!serviceReady.isCompleted) serviceReady.complete(Unit)
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            serviceMessenger = null
        }
    }

    init {
        appContext.bindService(Intent(appContext, GoonEngineService::class.java), connection, Context.BIND_AUTO_CREATE)
    }

    private fun readResultPayload(bundle: Bundle): String? {
        bundle.getString(GoonEngineService.KEY_RESULT_FILE)?.let { path ->
            val file = File(path)
            return runCatching { file.readText().also { file.delete() } }.getOrNull()
        }
        return bundle.getString(GoonEngineService.KEY_RESULT)
    }

    private fun messagePayload(script: String): Bundle {
        val bundle = Bundle()
        if (script.toByteArray().size > GoonEngineService.IPC_FILE_THRESHOLD) {
            val file = File(appContext.cacheDir, "engine-script-${System.nanoTime()}.txt")
            file.writeText(script)
            bundle.putString(GoonEngineService.KEY_SCRIPT_FILE, file.absolutePath)
        } else {
            bundle.putString(GoonEngineService.KEY_SCRIPT, script)
        }
        return bundle
    }

    private suspend fun evaluate(script: String): String = withContext(Dispatchers.Main) {
        serviceReady.await()
        val id = nextMessageId.getAndIncrement()
        val result = CompletableDeferred<String>()
        pendingReplies[id] = result
        val message = Message.obtain(null, GoonEngineService.MSG_EVALUATE, id, 0)
        message.replyTo = replyMessenger
        message.data = messagePayload(script)
        try {
            serviceMessenger?.send(message) ?: throw IllegalStateException("Goonchess engine service is unavailable")
        } catch (error: Throwable) {
            pendingReplies.remove(id)
            throw error
        }
        result.await()
    }

    private fun jsString(value: String): String = JSONObject.quote(value)

    private suspend fun callString(method: String, vararg arguments: Any?): String {
        val args = arguments.joinToString(",") {
            when (it) {
                null -> "null"
                is Number, is Boolean -> it.toString()
                else -> jsString(it.toString())
            }
        }
        val raw = evaluate("GoonIOS.$method($args)")
        return JSONArray("[$raw]").getString(0)
    }

    private fun jsonObjects(arrayJson: String): List<String> {
        val array = JSONArray(arrayJson)
        return List(array.length()) { array.getJSONObject(it).toString() }
    }

    suspend fun templates(): List<TemplateInfo> =
        withContext(Dispatchers.Default) { json.decodeFromString(callString("templates")) }

    suspend fun createGame(templateId: String): EngineGame = gameResult(callString("createGame", templateId))

    suspend fun createCustomGame(variantJson: String): EngineGame = gameResult(callString("createCustomGame", variantJson))

    suspend fun exportGcn(stateJson: String): String = callString("exportGcn", stateJson)

    suspend fun blankVariant(width: Int, height: Int): String =
        JSONObject(callString("blankVariant", width, height)).toString()

    suspend fun makePiece(specJson: String): String =
        JSONObject(callString("makePiece", specJson)).toString()

    suspend fun rollDice(stateJson: String, pieceId: String): EngineGame =
        gameResult(callString("rollDice", stateJson, pieceId))

    suspend fun applyMove(stateJson: String, moveJson: String): EngineGame =
        gameResult(callString("applyMove", stateJson, moveJson))

    suspend fun legalMoves(stateJson: String, x: Int, y: Int): List<UiMove> = withContext(Dispatchers.Default) {
        val array = callString("legalMoves", stateJson, x, y)
        jsonObjects(array).map { raw ->
            UiMove(json.decodeFromString<Move>(raw), raw)
        }
    }

    suspend fun dropMoves(stateJson: String, typeId: String?): List<UiMove> = withContext(Dispatchers.Default) {
        val array = callString("dropMoves", stateJson, typeId)
        jsonObjects(array).map { raw ->
            UiMove(json.decodeFromString<Move>(raw), raw)
        }
    }

    suspend fun passMove(stateJson: String): String? {
        val result = callString("passMove", stateJson)
        return if (result == "null") null else JSONObject(result).toString()
    }

    suspend fun botMove(stateJson: String, level: String, seed: Int, timeMs: Int): String? {
        val result = JSONObject(callString("botMove", stateJson, level, seed, timeMs))
        val move = result.optJSONObject("move") ?: return null
        return move.toString()
    }

    private suspend fun gameResult(raw: String): EngineGame = withContext(Dispatchers.Default) {
        val result = JSONObject(raw)
        val stateJson = result.getJSONObject("state").toString()
        EngineGame(
            stateJson = stateJson,
            state = json.decodeFromString(stateJson),
            check = result.optBoolean("check"),
        )
    }

    fun decodeState(stateJson: String): GameState = json.decodeFromString(stateJson)

    fun decodeVariant(variantJson: String): Variant = json.decodeFromString(variantJson)

    fun encodeState(value: GameState): String = json.encodeToString(GameState.serializer(), value)

    fun close() {
        runCatching { appContext.unbindService(connection) }
    }
}
