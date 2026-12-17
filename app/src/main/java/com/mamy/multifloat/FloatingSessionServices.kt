package com.mamy.multifloat

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat

data class BrowserProfile(
    val browserName: String,
    val userAgent: String,
    val accentColor: String
)

abstract class BaseFloatingSessionService : Service() {

    private lateinit var windowManager: WindowManager
    private lateinit var rootView: LinearLayout
    private lateinit var bodyContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var params: WindowManager.LayoutParams

    private var isMinimized = false
    private var currentWidthPx = 0
    private var currentHeightPx = 0

    abstract val sessionNumber: Int

    private fun getProfileForSession(num: Int): BrowserProfile {
        return when (num) {
            1 -> BrowserProfile(
                "Firefox",
                "Mozilla/5.0 (Android 10; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0",
                "#FF7139"
            )
            2 -> BrowserProfile(
                "Chrome",
                "Mozilla/5.0 (Linux; Android 10; CPH1911) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
                "#4285F4"
            )
            3 -> BrowserProfile(
                "Brave",
                "Mozilla/5.0 (Linux; Android 10; CPH1911) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
                "#FB542B"
            )
            4 -> BrowserProfile(
                "Edge",
                "Mozilla/5.0 (Linux; Android 10; CPH1911) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 EdgA/126.0.0.0",
                "#0078D7"
            )
            5 -> BrowserProfile(
                "Opera",
                "Mozilla/5.0 (Linux; Android 10; CPH1911) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 OPR/82.0.0.0",
                "#FF1B2D"
            )
            6 -> BrowserProfile(
                "Samsung",
                "Mozilla/5.0 (Linux; Android 10; CPH1911) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
                "#6C63FF"
            )
            7 -> BrowserProfile(
                "DuckDuckGo",
                "Mozilla/5.0 (Linux; Android 10; CPH1911) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
                "#DE5833"
            )
            else -> BrowserProfile(
                "Firefox",
                "Mozilla/5.0 (Android 10; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0",
                "#00BFA5"
            )
        }
    }

    private fun makePillButton(textLabel: String, bgHex: String, textHex: String = "#FFFFFF"): TextView {
        return TextView(this).apply {
            text = textLabel
            setTextColor(Color.parseColor(textHex))
            textSize = 11f
            gravity = Gravity.CENTER
            val padH = (7 * resources.displayMetrics.density).toInt()
            val padV = (4 * resources.displayMetrics.density).toInt()
            setPadding(padH, padV, padH, padV)
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 14 * resources.displayMetrics.density
                setColor(Color.parseColor(bgHex))
            }
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                leftMargin = (4 * resources.displayMetrics.density).toInt()
            }
            layoutParams = lp
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate() {
        super.onCreate()
        startForegroundNotif()

        val profile = getProfileForSession(sessionNumber)
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val density = resources.displayMetrics.density
        val minWidthPx = (210 * density).toInt()
        val minHeightPx = (200 * density).toInt()
        val maxWidthPx = (resources.displayMetrics.widthPixels * 0.96).toInt()
        val maxHeightPx = (resources.displayMetrics.heightPixels * 0.82).toInt()

        currentWidthPx = (285 * density).toInt()
        currentHeightPx = (370 * density).toInt()

        params = WindowManager.LayoutParams(
            currentWidthPx,
            currentHeightPx,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = ((sessionNumber - 1) % 3) * (20 * density).toInt()
            y = (85 * density).toInt() + ((sessionNumber - 1) % 4) * (28 * density).toInt()
        }

        rootView = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 14 * density
                setColor(Color.parseColor("#141821"))
                setStroke((1.5f * density).toInt(), Color.parseColor(profile.accentColor))
            }
            val pad = (4 * density).toInt()
            setPadding(pad, pad, pad, pad)
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 11 * density
                setColor(Color.parseColor("#1F2633"))
            }
            setPadding(
                (8 * density).toInt(),
                (6 * density).toInt(),
                (6 * density).toInt(),
                (6 * density).toInt()
            )
        }

        val badge = TextView(this).apply {
            text = "S$sessionNumber"
            setTextColor(Color.WHITE)
            textSize = 11f
            setPadding(
                (6 * density).toInt(),
                (3 * density).toInt(),
                (6 * density).toInt(),
                (3 * density).toInt()
            )
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 9 * density
                setColor(Color.parseColor(profile.accentColor))
            }
        }

        val title = TextView(this).apply {
            text = profile.browserName
            setTextColor(Color.parseColor("#F3F4F6"))
            textSize = 11f
            maxLines = 1
            layoutParams = LinearLayout.LayoutParams(
                0,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                1f
            ).apply {
                leftMargin = (6 * density).toInt()
            }
        }

        val igBtn = makePillButton("IG", "#C13584")
        val prBtn = makePillButton("PR", "#2563EB")
        val reloadBtn = makePillButton("↻", "#2E3748")
        val minBtn = makePillButton("—", "#2E3748")
        val closeBtn = makePillButton("✕", "#991B1B")

        header.addView(badge)
        header.addView(title)
        header.addView(igBtn)
        header.addView(prBtn)
        header.addView(reloadBtn)
        header.addView(minBtn)
        header.addView(closeBtn)

        var dragStartX = 0
        var dragStartY = 0
        var touchStartX = 0f
        var touchStartY = 0f
        header.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    dragStartX = params.x
                    dragStartY = params.y
                    touchStartX = event.rawX
                    touchStartY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.x = dragStartX + (event.rawX - touchStartX).toInt()
                    params.y = dragStartY + (event.rawY - touchStartY).toInt()
                    windowManager.updateViewLayout(rootView, params)
                    true
                }
                else -> false
            }
        }

        bodyContainer = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            ).apply {
                topMargin = (4 * density).toInt()
            }
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#0F172A"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.loadWithOverviewMode = true
            settings.useWideViewPort = true
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            settings.userAgentString = profile.userAgent

            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val targetUrl = request?.url?.toString() ?: return false
                    if (targetUrl.startsWith("intent://")) {
                        val fallbackUrl = request.url?.getQueryParameter("browser_fallback_url")
                        if (!fallbackUrl.isNullOrBlank()) {
                            view?.loadUrl(fallbackUrl)
                            return true
                        }
                        return true
                    }
                    view?.loadUrl(targetUrl)
                    return true
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    if (url != null && (url.contains("pr.social") || url.contains("instagram.com"))) {
                        injectUserScript(view)
                    }
                }
            }
            loadUrl("https://pr.social/tasks")
        }

        val resizeHandle = TextView(this).apply {
            text = "+"
            setTextColor(Color.WHITE)
            textSize = 16f
            gravity = Gravity.CENTER
            val sizePx = (30 * density).toInt()
            layoutParams = FrameLayout.LayoutParams(sizePx, sizePx, Gravity.BOTTOM or Gravity.END).apply {
                setMargins(0, 0, (5 * density).toInt(), (5 * density).toInt())
            }
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 12 * density
                setColor(Color.parseColor("#E61F2633"))
                setStroke((1.5f * density).toInt(), Color.parseColor(profile.accentColor))
            }
        }

        var resizeStartW = 0
        var resizeStartH = 0
        var resizeTouchX = 0f
        var resizeTouchY = 0f
        resizeHandle.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    if (isMinimized) return@setOnTouchListener false
                    resizeStartW = params.width
                    resizeStartH = params.height
                    resizeTouchX = event.rawX
                    resizeTouchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    if (isMinimized) return@setOnTouchListener false
                    val nextW = (resizeStartW + (event.rawX - resizeTouchX).toInt()).coerceIn(minWidthPx, maxWidthPx)
                    val nextH = (resizeStartH + (event.rawY - resizeTouchY).toInt()).coerceIn(minHeightPx, maxHeightPx)
                    currentWidthPx = nextW
                    currentHeightPx = nextH
                    params.width = nextW
                    params.height = nextH
                    windowManager.updateViewLayout(rootView, params)
                    true
                }
                else -> false
            }
        }

        igBtn.setOnClickListener { webView.loadUrl("https://www.instagram.com/") }
        prBtn.setOnClickListener { webView.loadUrl("https://pr.social/tasks") }
        reloadBtn.setOnClickListener { webView.reload() }
        minBtn.setOnClickListener {
            isMinimized = !isMinimized
            if (isMinimized) {
                bodyContainer.visibility = View.GONE
                params.height = WindowManager.LayoutParams.WRAP_CONTENT
            } else {
                bodyContainer.visibility = View.VISIBLE
                params.height = currentHeightPx
            }
            windowManager.updateViewLayout(rootView, params)
        }
        closeBtn.setOnClickListener { stopSelf() }

        bodyContainer.addView(webView)
        bodyContainer.addView(resizeHandle)

        rootView.addView(header)
        rootView.addView(bodyContainer)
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
        val profile = getProfileForSession(sessionNumber)
        val notif = NotificationCompat.Builder(this, channelId)
            .setContentTitle("Session $sessionNumber • ${profile.browserName}")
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
