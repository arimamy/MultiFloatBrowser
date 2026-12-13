package com.mamy.multifloat

import android.app.Application
import android.os.Build
import android.webkit.WebView

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val processName = getProcessName()
            if (processName != packageName) {
                val suffix = processName.substringAfterLast(":").ifEmpty { "default" }
                WebView.setDataDirectorySuffix("profile_$suffix")
            }
        }
    }
}
