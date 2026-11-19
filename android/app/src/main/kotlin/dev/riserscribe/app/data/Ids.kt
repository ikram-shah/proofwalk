package dev.riserscribe.app.data

import java.security.SecureRandom
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

private val rnd = SecureRandom()
/** UUIDv7: time-ordered, client-generated, so offline writes and late cloud results match the same finding. */
fun uuid7(nowMs: Long = System.currentTimeMillis()): String {
    val b = ByteArray(16); rnd.nextBytes(b)
    for (i in 0 until 6) b[i] = (nowMs ushr (40 - 8 * i)).toByte()
    b[6] = ((b[6].toInt() and 0x0f) or 0x70).toByte()
    b[8] = ((b[8].toInt() and 0x3f) or 0x80).toByte()
    val h = b.joinToString("") { "%02x".format(it) }
    return "${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}"
}
private val ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)
fun nowIso(): String = ISO.format(Instant.now())
