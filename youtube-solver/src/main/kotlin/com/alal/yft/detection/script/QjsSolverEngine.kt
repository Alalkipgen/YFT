package com.alal.yft.detection.script

import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import kotlin.concurrent.thread
import kotlin.coroutines.resume

/**
 * Runs the bundled yt-dlp ejs solver in a quickjs-ng `qjs` process, one process per job.
 *
 * For a computer or any JVM without a WebView. The host script is the ejs lib and core from this
 * jar between a small prelude, shim and driver; it reads the job from stdin and writes the solver's
 * JSON to stdout. `qjs` gets only `--std` for stdin and stdout, no arguments from the job, and the
 * process is killed when the caller stops waiting (the runner's timeout).
 *
 * @param qjs the `qjs` executable (quickjs-ng 0.18.0 or newer; older builds can take minutes).
 * @param workDir where the host script is written once per content (`yft-ejs-host-<hash>.js`).
 */
class QjsSolverEngine(
    private val qjs: File,
    private val workDir: File = File(System.getProperty("java.io.tmpdir")),
    private val maxOutputChars: Int = EjsSolverProtocol.MAX_OUTPUT_CHARS,
) : SolverEngine {
    @Volatile
    private var host: File? = null

    override val isAvailable: Boolean
        get() = qjs.isFile && qjs.canExecute()

    override suspend fun run(input: String): String? {
        if (!isAvailable) return null
        val script = hostScript() ?: return null
        val process = try {
            ProcessBuilder(qjs.path, "--std", "-C", script.path)
                // Redirect.DISCARD is Java 9 and only on newer Android: the same file it names, by hand.
                .redirectError(ProcessBuilder.Redirect.to(File(if (File.separatorChar == '\\') "NUL" else "/dev/null")))
                .start()
        } catch (_: IOException) {
            return null
        }
        return suspendCancellableCoroutine { continuation ->
            continuation.invokeOnCancellation { process.destroyForcibly() }
            thread(name = "yft-qjs", isDaemon = true) {
                val output = try {
                    process.outputStream.use { it.write(input.toByteArray(Charsets.UTF_8)) }
                    // UTF-8 never takes fewer bytes than chars, so this bound keeps any output within the char cap.
                    val bytes = process.inputStream.use { readAtMost(it, maxOutputChars * 4 + 1) }
                    val code = process.waitFor()
                    val text = bytes.toString(Charsets.UTF_8)
                    text.takeIf { code == 0 && it.isNotBlank() && it.length <= maxOutputChars }
                } catch (_: IOException) {
                    null
                } catch (_: InterruptedException) {
                    null
                } finally {
                    process.destroyForcibly()
                }
                if (continuation.isActive) continuation.resume(output)
            }
        }
    }

    /** The host script for this jar's ejs files, written atomically once per content. */
    private fun hostScript(): File? {
        host?.takeIf { it.isFile }?.let { return it }
        return try {
            val parts = HOST_PARTS.map { part -> resource(part) ?: return null }
            val text = parts.joinToString("\n")
            val bytes = text.toByteArray(Charsets.UTF_8)
            val hash = MessageDigest.getInstance("SHA-256").digest(bytes)
                .take(8).joinToString("") { "%02x".format(it) }
            workDir.mkdirs()
            val target = File(workDir, "yft-ejs-host-$hash.js")
            if (!target.isFile || target.length() != bytes.size.toLong()) {
                val temp = File.createTempFile("yft-ejs-host-", ".tmp", workDir)
                temp.writeBytes(bytes)
                try {
                    Files.move(temp.toPath(), target.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
                } catch (_: AtomicMoveNotSupportedException) {
                    Files.move(temp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
                }
            }
            target.also { host = it }
        } catch (_: IOException) {
            null
        }
    }

    /** Up to [limit] bytes of [input] (InputStream.readNBytes is Java 9+ and not on older Android). */
    private fun readAtMost(input: java.io.InputStream, limit: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(64 * 1024)
        while (out.size() < limit) {
            val n = input.read(buffer, 0, minOf(buffer.size, limit - out.size()))
            if (n < 0) break
            out.write(buffer, 0, n)
        }
        return out.toByteArray()
    }

    private fun resource(name: String): String? =
        QjsSolverEngine::class.java.getResourceAsStream("$RESOURCES/$name")?.use { it.readBytes().toString(Charsets.UTF_8) }

    companion object {
        private const val RESOURCES = "/com/alal/yft/youtube/solver"

        /** The host's parts in order; the two ejs files come from app/src/main/assets/youtube-solver. */
        private val HOST_PARTS = listOf(
            "qjs-prelude.js",
            "yt.solver.lib.min.js",
            "qjs-shim.js",
            "yt.solver.core.min.js",
            "qjs-driver.js",
        )
    }
}
