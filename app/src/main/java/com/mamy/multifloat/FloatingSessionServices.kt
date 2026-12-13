package com.mamy.multifloat

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat

abstract class BaseFloatingSessionService : Service() {

    private lateinit var windowManager: WindowManager
    private lateinit var rootView: LinearLayout
    private lateinit var webView: WebView
    private lateinit var params: WindowManager.LayoutParams
    private var isMinimized = false
    abstract val sessionNumber: Int

    override fun onBind(intent: Intent?): IBinder? = null

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate() {
        super.onCreate()
        startForegroundNotif()

        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val density = resources.displayMetrics.density
        val widthPx = (240 * density).toInt()
        val heightPx = (340 * density).toInt()

        params = WindowManager.LayoutParams(
            widthPx,
            heightPx,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = ((sessionNumber - 1) % 4) * 35
            y = 110 + ((sessionNumber - 1) % 5) * 45
        }

        rootView = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#1E1E1E"))
            setPadding(4, 4, 4, 4)
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundColor(Color.parseColor("#2D2D2D"))
            setPadding(12, 6, 12, 6)
            gravity = Gravity.CENTER_VERTICAL
        }

        val title = TextView(this).apply {
            text = "S$sessionNumber • Glisser"
            setTextColor(Color.WHITE)
            textSize = 12f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }

        val reloadBtn = Button(this).apply {
            text = "↻"
            textSize = 11f
            setOnClickListener { webView.reload() }
        }

        val minBtn = Button(this).apply {
            text = "—"
            textSize = 11f
            setOnClickListener {
                isMinimized = !isMinimized
                if (isMinimized) {
                    webView.visibility = View.GONE
                    params.height = WindowManager.LayoutParams.WRAP_CONTENT
                } else {
                    webView.visibility = View.VISIBLE
                    params.height = heightPx
                }
                windowManager.updateViewLayout(rootView, params)
            }
        }

        val closeBtn = Button(this).apply {
            text = "✕"
            textSize = 11f
            setOnClickListener { stopSelf() }
        }

        header.addView(title)
        header.addView(reloadBtn)
        header.addView(minBtn)
        header.addView(closeBtn)

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        header.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.x = initialX + (event.rawX - initialTouchX).toInt()
                    params.y = initialY + (event.rawY - initialTouchY).toInt()
                    windowManager.updateViewLayout(rootView, params)
                    true
                }
                else -> false
            }
        }

        webView = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            settings.userAgentString =
                "Mozilla/5.0 (Linux; Android 10; CPH1911) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"

            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    injectUserScript(view)
                }
            }
            loadUrl("https://pr.social/tasks")
        }

        rootView.addView(header)
        rootView.addView(webView)
        windowManager.addView(rootView, params)
    }

    private fun injectUserScript(view: WebView?) {
        try {
            val script = assets.open("mamy_social.js").bufferedReader().use { it.readText() }
            if (script.isNotBlank()) {
                view?.evaluateJavascript(script, null)
            }
        } catch (_: Exception) {
        }
    }

    private fun startForegroundNotif() {
        val channelId = "multifloat_channel"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "MultiFloat Sessions",
                NotificationManager.IMPORTANCE_LOW
            )
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
        val notif = NotificationCompat.Builder(this, channelId)
            .setContentTitle("MultiFloat Session $sessionNumber")
            .setContentText("Fenêtre flottante active")
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .build()
        startForeground(100 + sessionNumber, notif)
    }

    override fun onDestroy() {
        super.onDestroy()
        if (::rootView.isInitialized) {
            windowManager.removeView(rootView)
        }
        if (::webView.isInitialized) {
            webView.destroy()
        }
    }
}

class Session1Service : BaseFloatingSessionService() { override val sessionNumber = 1 }
class Session2Service : BaseFloatingSessionService() { override val sessionNumber = 2 }
class Session3Service : BaseFloatingSessionService() { override val sessionNumber = 3 }
class Session4Service : BaseFloatingSessionService() { override val sessionNumber = 4 }
class Session5Service : BaseFloatingSessionService() { override val sessionNumber = 5 }
class Session6Service : BaseFloatingSessionService() { override val sessionNumber = 6 }
class Session7Service : BaseFloatingSessionService() { override val sessionNumber = 7 }
class Session8Service : BaseFloatingSessionService() { override val sessionNumber = 8 }
