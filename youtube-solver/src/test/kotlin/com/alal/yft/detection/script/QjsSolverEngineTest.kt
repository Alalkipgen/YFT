package com.alal.yft.detection.script

import com.alal.yft.extractor.api.json.BoundedJsonParser
import com.alal.yft.extractor.api.json.JsonValue
import com.alal.yft.extractor.api.json.asArrayOrEmpty
import com.alal.yft.extractor.api.json.asStringOrNull
import com.alal.yft.extractor.api.json.get
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class QjsSolverEngineTest {
    private val qjs = System.getenv("YFT_QJS")?.takeIf { it.isNotBlank() }?.let(::File)
    private val required = System.getenv("YFT_SOLVER_VECTORS_REQUIRED") == "true"

    private fun requireQjs(): File {
        if (required) assertTrue("YFT_QJS must name the qjs binary", qjs?.canExecute() == true)
        assumeTrue("YFT_QJS is not set; the qjs checks are skipped", qjs?.canExecute() == true)
        return qjs!!
    }

    @Test
    fun `a missing binary is unavailable and answers nothing`() = runBlocking {
        val engine = QjsSolverEngine(File("/nonexistent/qjs"))
        assertFalse(engine.isAvailable)
        assertNull(engine.run("{}"))
    }

    @Test
    fun `the jar carries the ejs files and the host parts`() {
        for (name in listOf("yt.solver.lib.min.js", "yt.solver.core.min.js", "qjs-driver.js")) {
            assertNotNull(name, javaClass.getResource("/com/alal/yft/youtube/solver/$name"))
        }
    }

    @Test
    fun `a bad job answers the solver error shape`() = runBlocking {
        val engine = QjsSolverEngine(requireQjs(), Files.createTempDirectory("qjs").toFile())
        val output = engine.run("not json")
        val parsed = BoundedJsonParser.parse(assertNotNullValue(output))
        assertEquals("error", parsed!!["type"]?.asStringOrNull)
    }

    @Test
    fun `cancelling kills the process`() = runBlocking {
        val engine = QjsSolverEngine(requireQjs(), Files.createTempDirectory("qjs").toFile())
        // A job whose player never parses fast enough: the caller's timeout must end the run quickly.
        val started = System.nanoTime()
        val big = "{\"type\":\"player\",\"player\":\"" + "a=1;".repeat(2_000_000) + "\",\"requests\":[{\"type\":\"n\",\"challenges\":[\"x\"]}]}"
        val result = withTimeoutOrNull(300) { engine.run(big) }
        assertNull(result)
        assertTrue("cancel took too long", System.nanoTime() - started < 5_000_000_000L)
    }

    /**
     * The offline solver vectors (scripts/youtube-solver-vectors.json, from yt-dlp ejs's tests) through
     * qjs with each player read from YFT_SOLVER_PLAYERS/<player>.js (fetched once by CI and cached).
     */
    @Test
    fun `qjs solves every offline vector`() = runBlocking {
        val engine = QjsSolverEngine(requireQjs(), Files.createTempDirectory("qjs").toFile())
        val players = System.getenv("YFT_SOLVER_PLAYERS")?.let(::File)
        if (required) assertTrue("YFT_SOLVER_PLAYERS must name the cached players", players?.isDirectory == true)
        assumeTrue("YFT_SOLVER_PLAYERS is not set", players?.isDirectory == true)
        val vectors = BoundedJsonParser.parse(File(System.getProperty("yft.solverVectors")).readText())
        var checked = 0
        for (vector in vectors!!.asArrayOrEmpty) {
            val id = vector["player"]?.asStringOrNull!!
            val source = File(players, "$id.js").readText()
            val n = pairs(vector["n"])
            val sig = pairs(vector["sig"])
            val batch = EjsSolverProtocol.Batch(n.keys.toList(), sig.keys.toList())
            val output = engine.run(EjsSolverProtocol.encode(EjsSolverProtocol.Player.Raw(source), batch, false))
            val decoded = EjsSolverProtocol.decode(assertNotNullValue(output), batch) as EjsSolverProtocol.Decoded.Solved
            assertEquals("player $id n", n, decoded.rate)
            assertEquals("player $id sig", sig, decoded.signature)
            checked += n.size + sig.size
        }
        assertTrue(checked > 0)
    }

    private fun pairs(value: JsonValue?): Map<String, String> =
        value.asArrayOrEmpty.associate { it["input"]?.asStringOrNull!! to it["expected"]?.asStringOrNull!! }

    private fun assertNotNullValue(value: String?): String {
        assertNotNull(value)
        return value!!
    }
}
