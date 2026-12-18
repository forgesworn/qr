package dev.forgesworn.qr.scanner.consumer

import dev.forgesworn.qr.scanner.QrScannerOptions

fun options(): QrScannerOptions = QrScannerOptions(accept = { it.startsWith("https://") }, allowPaste = true)
