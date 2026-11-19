package dev.riserscribe.app

import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory

/** Debug builds: App Check debug provider. The debug token is printed to logcat; register it (HUMAN_TODO H4). Never committed. */
object AppCheckSetup { fun install() = Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance()) }
