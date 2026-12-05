package com.coobyk.goonchess

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.WebView
import android.webkit.WebViewClient
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import org.json.JSONArray
import org.json.JSONObject
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

@SuppressLint("SetJavaScriptEnabled")
class GoonJsEngine(context: Context) {
    private val json = Json { ignoreUnknownKeys = true }
    private val ready = CompletableDeferred<Unit>()
    private val webView = WebView(context.applicationContext)

    init {
        webView.settings.javaScriptEnabled = true
        webView.settings.allowFileAccess = true
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                if (!ready.isCompleted) ready.complete(Unit)
            }
        }
        webView.loadDataWithBaseURL(
            "file:///android_asset/",
            "<html><head><script src=\"goonchess-engine.js\"></script></head><body></body></html>",
            "text/html",
            "utf-8",
            null,
        )
    }

    private suspend fun evaluate(script: String): String = withContext(Dispatchers.Main) {
        ready.await()
        suspendCancellableCoroutine { continuation ->
            webView.evaluateJavascript(script) { raw ->
                if (!continuation.isActive) return@evaluateJavascript
                if (raw == null || raw == "null") {
                    continuation.resumeWithException(IllegalStateException("Goonchess engine returned no result"))
                } else {
                    continuation.resume(raw)
                }
            }
        }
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
        json.decodeFromString(callString("templates"))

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

    suspend fun legalMoves(stateJson: String, x: Int, y: Int): List<UiMove> {
        val array = callString("legalMoves", stateJson, x, y)
        return jsonObjects(array).map { raw ->
            UiMove(json.decodeFromString<Move>(raw), raw)
        }
    }

    suspend fun dropMoves(stateJson: String, typeId: String?): List<UiMove> {
        val array = callString("dropMoves", stateJson, typeId)
        return jsonObjects(array).map { raw ->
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

    private fun gameResult(raw: String): EngineGame {
        val result = JSONObject(raw)
        val stateJson = result.getJSONObject("state").toString()
        return EngineGame(
            stateJson = stateJson,
            state = json.decodeFromString(stateJson),
            check = result.optBoolean("check"),
        )
    }

    fun decodeState(stateJson: String): GameState = json.decodeFromString(stateJson)

    fun decodeVariant(variantJson: String): Variant = json.decodeFromString(variantJson)

    fun encodeState(value: GameState): String = json.encodeToString(GameState.serializer(), value)

    fun close() {
        webView.destroy()
    }
}
