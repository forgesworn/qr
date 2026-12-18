package dev.forgesworn.qr.scanner.consumer

import android.os.Bundle
import androidx.activity.ComponentActivity
import dev.forgesworn.qr.scanner.QrScanResult
import dev.forgesworn.qr.scanner.QrScannerOverlay

class ScanActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        QrScannerOverlay.open(this, options()) { result ->
            when (result) {
                is QrScanResult.Read -> setResult(RESULT_OK)
                is QrScanResult.Cancelled -> setResult(RESULT_CANCELED)
            }
            finish()
        }
    }
}
