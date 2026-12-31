package com.coobyk.goonchess

import android.annotation.SuppressLint
import android.app.Service
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.File

class GoonEngineService : Service() {
    companion object {
        const val MSG_EVALUATE = 1
        const val MSG_RESULT = 2
        const val KEY_SCRIPT = "script"
        const val KEY_SCRIPT_FILE = "scriptFile"
        const val KEY_RESULT = "result"
        const val KEY_RESULT_FILE = "resultFile"
        const val KEY_ERROR = "error"
        const val IPC_FILE_THRESHOLD = 64 * 1024
    }

    private data class PendingEvaluation(val id: Int, val script: String, val replyTo: Messenger)

    private lateinit var webView: WebView
    private var pageReady = false
    private val pending = ArrayDeque<PendingEvaluation>()
    private val activeReplies = mutableMapOf<Int, Messenger>()
    private val incomingMessenger = Messenger(IncomingHandler())

    inner class IncomingHandler : Handler(Looper.getMainLooper()) {
        override fun handleMessage(message: Message) {
            if (message.what != MSG_EVALUATE) return
            val replyTo = message.replyTo ?: return
            val script = readIncomingPayload(message.data)
            val evaluation = PendingEvaluation(message.arg1, script, replyTo)
            if (pageReady) evaluate(evaluation) else pending.addLast(evaluation)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate() {
        super.onCreate()
        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.allowFileAccess = true
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                pageReady = true
                while (pending.isNotEmpty()) evaluate(pending.removeFirst())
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

    override fun onBind(intent: Intent?): IBinder = incomingMessenger.binder

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    private fun readIncomingPayload(bundle: Bundle): String {
        bundle.getString(KEY_SCRIPT_FILE)?.let { path ->
            val file = File(path)
            return runCatching { file.readText().also { file.delete() } }.getOrDefault("")
        }
        return bundle.getString(KEY_SCRIPT).orEmpty()
    }

    private fun evaluate(evaluation: PendingEvaluation) {
        activeReplies[evaluation.id] = evaluation.replyTo
        webView.evaluateJavascript(evaluation.script) { raw ->
            val reply = activeReplies.remove(evaluation.id) ?: return@evaluateJavascript
            sendResult(reply, evaluation.id, raw)
        }
    }

    private fun sendResult(replyTo: Messenger, id: Int, raw: String?) {
        val response = Message.obtain(null, MSG_RESULT, id, 0)
        val bundle = Bundle()
        if (raw == null || raw == "null") {
            bundle.putString(KEY_ERROR, "Goonchess engine returned no result")
        } else if (raw.toByteArray().size > IPC_FILE_THRESHOLD) {
            val file = File(cacheDir, "engine-result-$id-${System.nanoTime()}.txt")
            runCatching { file.writeText(raw) }
                .onSuccess { bundle.putString(KEY_RESULT_FILE, file.absolutePath) }
                .onFailure { bundle.putString(KEY_ERROR, it.message ?: "Could not write engine result") }
        } else {
            bundle.putString(KEY_RESULT, raw)
        }
        response.data = bundle
        runCatching { replyTo.send(response) }
    }
}
