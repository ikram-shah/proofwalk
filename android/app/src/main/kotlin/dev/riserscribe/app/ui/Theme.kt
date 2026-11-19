package dev.riserscribe.app.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

object RS {
    val bg = Color(0xFF0E1116); val surface = Color(0xFF171B22); val surface2 = Color(0xFF20262F); val text = Color(0xFFF2F4F7); val muted = Color(0xFFA9B2BE)
    val red = Color(0xFFE5484D); val yellow = Color(0xFFF5C451); val green = Color(0xFF46A758); val blue = Color(0xFF5EB1EF); val outline = Color(0xFF3A424E)
    val minTouch = 56.dp
}

/** Dark, high-contrast by default (gloved hands, dim riser rooms). */
@Composable fun RiserTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = darkColorScheme(primary = RS.blue, onPrimary = Color.Black, background = RS.bg, onBackground = RS.text, surface = RS.surface, onSurface = RS.text,
        surfaceVariant = RS.surface2, onSurfaceVariant = RS.muted, error = RS.red, outline = RS.outline),
    content = content,
)

fun classColor(c: String) = when (c) { "impairment", "critical" -> RS.red; "noncritical" -> RS.yellow; else -> RS.muted }
fun labelText(l: String) = when (l) { "READY" -> "Ready to file"; "CHECK" -> "Check this"; else -> "Needs your call" }
fun labelColor(l: String) = when (l) { "READY" -> RS.green; "CHECK" -> RS.yellow; else -> RS.red }
