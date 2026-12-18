package dev.forgesworn.qr.scanner

import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver

/**
 * A full-screen [QrScannerView] laid over an activity's content.
 *
 * It is a view, not a second Activity, so the screen underneath stays
 * visible: a host that locks or tears down when it is hidden (a WebView app
 * that locks on `visibilitychange`, say) is not disturbed. Back ends the scan
 * as [QrScanResult.Reason.BACK]; leaving the app (onStop) ends it as
 * [QrScanResult.Reason.BACKGROUND], so the host's own handling of being
 * hidden then works as before.
 *
 * [open] it on the main thread with the camera permission granted. The
 * result arrives once, on the main thread, after the scanner has been taken
 * off screen.
 */
public class QrScannerOverlay private constructor(
    private val activity: ComponentActivity,
    options: QrScannerOptions,
    private val onResult: (QrScanResult) -> Unit,
) {
    private val view = QrScannerView(activity, options) { done(it) }
    private var closed = false

    private val back = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() = view.cancel(QrScanResult.Reason.BACK)
    }
    private val stopObserver = LifecycleEventObserver { _, event ->
        if (event == Lifecycle.Event.ON_STOP) view.cancel(QrScanResult.Reason.BACKGROUND)
    }

    private fun show() {
        activity.findViewById<ViewGroup>(android.R.id.content).addView(view, ViewGroup.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        view.fitSystemBars()
        activity.onBackPressedDispatcher.addCallback(back)
        activity.lifecycle.addObserver(stopObserver)
        view.start(activity)
    }

    /** Ends the scan as cancelled for [reason], if it is still open. Main thread. */
    @JvmOverloads
    public fun cancel(reason: QrScanResult.Reason = QrScanResult.Reason.HOST) {
        view.cancel(reason)
    }

    private fun done(result: QrScanResult) {
        if (closed) return
        closed = true
        back.remove()
        activity.lifecycle.removeObserver(stopObserver)
        (view.parent as? ViewGroup)?.removeView(view)
        onResult(result)
    }

    public companion object {
        /** Opens a full-screen scanner over [activity]. Main thread, camera permission granted. */
        @JvmStatic
        public fun open(
            activity: ComponentActivity,
            options: QrScannerOptions,
            onResult: (QrScanResult) -> Unit,
        ): QrScannerOverlay = QrScannerOverlay(activity, options, onResult).also { it.show() }
    }
}
