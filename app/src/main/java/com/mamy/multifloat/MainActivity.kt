package com.mamy.multifloat

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {

    private val services = listOf(
        Pair("Session 1", Session1Service::class.java),
        Pair("Session 2", Session2Service::class.java),
        Pair("Session 3", Session3Service::class.java),
        Pair("Session 4", Session4Service::class.java),
        Pair("Session 5", Session5Service::class.java),
        Pair("Session 6", Session6Service::class.java),
        Pair("Session 7", Session7Service::class.java),
        Pair("Session 8", Session8Service::class.java)
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val scrollView = ScrollView(this)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 40, 40, 40)
        }

        val info = TextView(this).apply {
            text = "MultiFloat Browser (8 sessions)\nActive la superposition d'écran puis ouvre 1 à 2 sessions à la fois sur OPPO F11."
            textSize = 15f
            setPadding(0, 0, 0, 24)
        }
        layout.addView(info)

        val permBtn = Button(this).apply {
            text = "1. Autoriser superposition d'écran"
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

        services.forEachIndexed { index, (label, serviceClass) ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, 16, 0, 0)
            }

            val startBtn = Button(this).apply {
                text = "Ouvrir $label"
                setOnClickListener {
                    if (!Settings.canDrawOverlays(this@MainActivity)) {
                        Toast.makeText(this@MainActivity, "Active d'abord la permission overlay", Toast.LENGTH_SHORT).show()
                        return@setOnClickListener
                    }
                    val intent = Intent(this@MainActivity, serviceClass).apply {
                        putExtra("SESSION_ID", index + 1)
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
                setOnClickListener {
                    stopService(Intent(this@MainActivity, serviceClass))
                }
            }

            row.addView(startBtn)
            row.addView(stopBtn)
            layout.addView(row)
        }

        scrollView.addView(layout)
        setContentView(scrollView)
    }
}
