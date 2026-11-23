package dev.elementcall.app

import dev.elementcall.core.Engine
import dev.elementcall.core.Spec
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** The app's route parsing and element flow on the shared seed and spec (JVM, no device). */
class RouteTest {
    private val root = File("../..").canonicalFile
    @Test fun routeAndDemoCall() {
        val route = Route(File(root, "web/app/public/seed.json").readText())
        assertEquals(listOf("33-0142", "33-0177", "33-0201", "33-0233"), route.today.map { it.id })
        val engine = Engine(Spec { File(root, "spec/$it").readText() })
        val card = engine.caller.cards.compile("bridge", route.cardInput("33-0177", "107")!!)
        val r = engine.live(card, "rust bleeding at bearing, some section loss at bottom flange, girder 3 span 2")
        assertEquals(3, r.cs); assertEquals(5, r.primary); assertEquals(2, card.last?.cs)
    }
}
