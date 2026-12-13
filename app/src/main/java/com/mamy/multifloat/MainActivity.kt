package com.mamy.multifloat

import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

data class SessionItemConfig(
    val sessionNumber: Int,
    val browserName: String,
    val serviceClass: Class<*>
)

class MainActivity : AppCompatActivity() {

    private val sessionConfigs = listOf(
        SessionItemConfig(1, "Firefox", Session1Service::class.java),
        SessionItemConfig(2, "Chrome", Session2Service::class.java),
        SessionItemConfig(3, "Brave", Session3Service::class.java),
        SessionItemConfig(4, "Edge", Session4Service::class.java),
        SessionItemConfig(5, "Opera", Session5Service::class.java),
        SessionItemConfig(6, "Samsung", Session6Service::class.java),
        SessionItemConfig(7, "DuckDuckGo", Session7Service::class.java),
        SessionItemConfig(8, "Firefox", Session8Service::class.java)
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val density = resources.displayMetrics.density
        val padOuter = (16 * density).toInt()

        val scrollView = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#0F131A"))
        }

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padOuter, padOuter, padOuter, (28 * density).toInt())
        }

        val headerTitle = TextView(this).apply {
            text = "MultiFloat Browser"
            setTextColor(Color.WHITE)
            textSize = 22f
        }
        layout.addView(headerTitle)

        val subtitle = TextView(this).apply {
            text = "8 sessions isolées • Fenêtres flottantes redimensionnables avec le bouton +\nActive la superposition d'écran puis ouvre 1 à 2 sessions à la fois sur OPPO F11."
            setTextColor(Color.parseColor("#9CA3AF"))
            textSize = 13f
            setPadding(0, (6 * density).toInt(), 0, (16 * density).toInt())
        }
        layout.addView(subtitle)

        val permBtn = Button(this).apply {
            text = "1. Autoriser la superposition d'écran"
            setTextColor(Color.WHITE)
            textSize = 14f
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 12 * density
                setColor(Color.parseColor("#2563EB"))
            }
            setPadding(
                (14 * density).toInt(),
                (12 * density).toInt(),
                (14 * density).toInt(),
                (12 * density).toInt()
            )
            setOnClickListener {
                if (!Settings.canDrawOverlays(this@MainActivity)) {
                    startActivity(
                        Intent(
                            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:$packageName")
                        )
                    )
                } else {
                    Toast.makeText(this@MainActivity, "Permission déjà accordée", Toast.LENGTH_SHORT).show()
                }
            }
        }
        layout.addView(permBtn)

        sessionConfigs.forEach { cfg ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = 12 * density
                    setColor(Color.parseColor("#181E29"))
                    setStroke((1 * density).toInt(), Color.parseColor("#2A3344"))
                }
                setPadding(
                    (12 * density).toInt(),
                    (10 * density).toInt(),
                    (12 * density).toInt(),
                    (10 * density).toInt()
                )
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    topMargin = (10 * density).toInt()
                }
            }

            val labelView = TextView(this).apply {
                text = "S${cfg.sessionNumber} • ${cfg.browserName}"
                setTextColor(Color.WHITE)
                textSize = 14f
                layoutParams = LinearLayout.LayoutParams(
                    0,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    1f
                )
            }

            val startBtn = Button(this).apply {
                text = "Ouvrir"
                setTextColor(Color.WHITE)
                textSize = 12f
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = 10 * density
                    setColor(Color.parseColor("#16A34A"))
                }
                setPadding(
                    (12 * density).toInt(),
                    (6 * density).toInt(),
                    (12 * density).toInt(),
                    (6 * density).toInt()
                )
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    rightMargin = (8 * density).toInt()
                }
                setOnClickListener {
                    if (!Settings.canDrawOverlays(this@MainActivity)) {
                        Toast.makeText(this@MainActivity, "Active d'abord la permission overlay", Toast.LENGTH_SHORT).show()
                        return@setOnClickListener
                    }
                    val intent = Intent(this@MainActivity, cfg.serviceClass).apply {
                        putExtra("SESSION_ID", cfg.sessionNumber)
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        startForegroundService(intent)
                    } else {
                        startService(intent)
                    }
                }
            }

            val stopBtn = Button(this).apply {
                text = "Fermer"
                setTextColor(Color.WHITE)
                textSize = 12f
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = 10 * density
                    setColor(Color.parseColor("#B91C1C"))
                }
                setPadding(
                    (12 * density).toInt(),
                    (6 * density).toInt(),
                    (12 * density).toInt(),
                    (6 * density).toInt()
                )
                setOnClickListener {
                    stopService(Intent(this@MainActivity, cfg.serviceClass))
                }
            }

            card.addView(labelView)
            card.addView(startBtn)
            card.addView(stopBtn)
            layout.addView(card)
        }

        scrollView.addView(layout)
        setContentView(scrollView)
    }
}
