# QR scanner for Android

`io.github.forgesworn:qr-scanner`: a CameraX QR scanner view built on the
ForgeSworn Kotlin decoder. AndroidX only, with no Play services or ML Kit. It is
not yet published; from the next release, `release-maven.yml` publishes it to
Maven Central with the core, at the same version.

- Reads up to four codes per frame and takes the one nearest the box centre.
- Preview and analysis share one viewport, so the box on screen is the region
  decoded, at 1080p.
- Tap to focus with a ring, pinch or chips (0.5x, 1x, 2x, 5x where the lenses
  exist), a slider with minus and plus, double tap for 1x and 2x, and the light.
- Hints for too close, too dark and tap to focus; refocuses only when the
  camera reports it is unfocused or the picture goes soft.
- A haptic on a read, an idle pause, optional Paste a link.
- Strings are resources prefixed `qr_scanner_`, so an app can override them.

It needs minSdk 24, compileSdk 35, AGP 8.7 and Kotlin 2.0.21 or later. It
compiles against CameraX 1.4.1; an app with a newer CameraX resolves to its own.
The app asks for the camera permission; without it the scan ends as `CAMERA`.

## Full screen, over the current screen

```kotlin
QrScannerOverlay.open(activity, QrScannerOptions(allowPaste = true)) { result ->
    when (result) {
        is QrScanResult.Read -> handle(result.text)
        is QrScanResult.Cancelled -> Unit // CLOSED, BACK, BACKGROUND, REPLACED, HOST or CAMERA
    }
}
```

The overlay is a view over the activity's content, not a new Activity, so the
screen underneath stays visible. Back and leaving the app end the scan.

## Inside a layout or a Compose screen

```kotlin
AndroidView(factory = { context ->
    QrScannerView(context, QrScannerOptions(accept = { it.startsWith("bunker://") }, showClose = false)) { result ->
        if (result is QrScanResult.Read) onDecoded(result.text)
    }.also { it.start(lifecycleOwner) }
})
```

`accept` runs on the analysis thread; a refused code is ignored as if it were
not in view. The camera follows the lifecycle owner and is released when the
view leaves the window.

## Build

```bash
cd android
./gradlew :scanner:testDebugUnitTest :scanner:lintRelease :scanner:assembleRelease
```

The build substitutes this repository's `kotlin/` core for the published one.
Debug logs carry no decoded text: `adb shell setprop log.tag.QrScanner DEBUG`.

`consumer/` is a separate app that takes the scanner only through Maven
resolution. `scripts/check-maven.py` builds it against the staged artefacts,
and the release readback builds it again against Maven Central.
