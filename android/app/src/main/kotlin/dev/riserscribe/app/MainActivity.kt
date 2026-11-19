package dev.riserscribe.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.core.content.FileProvider
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import dev.riserscribe.app.ui.*
import java.io.File

class MainActivity : ComponentActivity() {
    private val vm: MainViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            RiserTheme {
                val nav = rememberNavController()
                NavHost(nav, startDestination = "route") {
                    composable("route") { RouteScreen(vm, open = { nav.navigate("building/$it") }, settings = { nav.navigate("settings") }) }
                    composable("building/{id}") { b -> BuildingScreen(vm, b.arguments!!.getString("id")!!, start = { nav.navigate("walk/$it") }, back = { nav.popBackStack() }) }
                    composable("walk/{id}") { b -> val id = b.arguments!!.getString("id")!!; WalkScreen(vm, id, review = { nav.navigate("review/$id") }) }
                    composable("review/{id}") { b -> val id = b.arguments!!.getString("id")!!; ReviewScreen(vm, id, export = { nav.navigate("export/$id") }, back = { nav.popBackStack() }) }
                    composable("export/{id}") { b -> ExportScreen(vm, b.arguments!!.getString("id")!!, share = ::sharePack, back = { nav.popBackStack() }) }
                    composable("settings") { SettingsScreen(vm, back = { nav.popBackStack() }, openEval = { nav.navigate("eval") }) }
                    composable("eval") { EvalScreen(vm, share = { name, body -> shareFiles(listOf(name to body), "application/json") }, back = { nav.popBackStack() }) }
                }
            }
        }
    }

    /** Native share-sheet closeout pack: CSV, plain-text summary, owner and AHJ notice drafts (D13). */
    private fun sharePack(csv: String, summary: String, notices: List<Pair<String, String>>) {
        val files = mutableListOf("closeout.csv" to csv, "summary.txt" to summary)
        if (notices.isNotEmpty()) files += "notices.txt" to notices.joinToString("\n\n----\n\n") { "${it.first}\n\n${it.second}" }
        shareFiles(files, "text/*")
    }

    private fun shareFiles(files: List<Pair<String, String>>, mime: String) {
        val dir = File(cacheDir, "exports").apply { mkdirs() }
        val uris = ArrayList<Uri>(files.map { (name, body) -> FileProvider.getUriForFile(this, "$packageName.files", File(dir, name).apply { writeText(body) }) })
        val send = Intent(if (uris.size == 1) Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE).apply {
            type = mime; addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            if (uris.size == 1) putExtra(Intent.EXTRA_STREAM, uris[0]) else putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
        }
        startActivity(Intent.createChooser(send, "Share closeout pack"))
    }
}
