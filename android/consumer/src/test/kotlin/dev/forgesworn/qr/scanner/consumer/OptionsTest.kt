package dev.forgesworn.qr.scanner.consumer

import dev.forgesworn.qr.scanner.QrScanResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OptionsTest {
    @Test
    fun publishedOptionsAndResults() {
        val options = options()
        assertTrue(options.accept("https://example.test/a"))
        assertFalse(options.accept("http://example.test/a"))
        assertTrue(options.allowPaste)
        val read = QrScanResult.Read("https://example.test/a", QrScanResult.Source.CAMERA)
        assertEquals(QrScanResult.Source.CAMERA, read.source)
        // The decoder arrives through the scanner's runtime dependency on the core.
        Class.forName("dev.forgesworn.qr.QrCode")
    }
}
