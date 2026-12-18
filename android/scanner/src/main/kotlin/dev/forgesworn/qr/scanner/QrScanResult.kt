package dev.forgesworn.qr.scanner

/**
 * What a scanner is asked to do.
 *
 * @property accept called on the analysis thread for each decoded text. A
 *   code it refuses is ignored as if it were not there, so pointing the
 *   camera at the wrong code does nothing. A throw counts as a refusal.
 * @property allowPaste offer "Paste a link", which reads the clipboard.
 * @property idleMs with nothing read and no touch for this long, the camera
 *   pauses until the user taps; 0 never pauses.
 * @property showClose show the close button. A full-screen scanner needs
 *   one; a scanner embedded in a screen with its own way back may not.
 */
public class QrScannerOptions @JvmOverloads constructor(
    public val accept: (String) -> Boolean = { true },
    public val allowPaste: Boolean = false,
    public val idleMs: Long = 20_000,
    public val showClose: Boolean = true,
)

/** How a scan ended: a code (or a pasted link), or a cancel with its reason. */
public sealed interface QrScanResult {
    public data class Read(val text: String, val source: Source) : QrScanResult

    public data class Cancelled(val reason: Reason) : QrScanResult

    public enum class Source { CAMERA, PASTE }

    public enum class Reason {
        /** The user pressed the close button. */
        CLOSED,
        /** The user pressed Back (full-screen scanner). */
        BACK,
        /** The app left the screen (full-screen scanner). */
        BACKGROUND,
        /** Another scanner took over. */
        REPLACED,
        /** The host app cancelled it. */
        HOST,
        /** The camera could not be started. */
        CAMERA,
    }
}
