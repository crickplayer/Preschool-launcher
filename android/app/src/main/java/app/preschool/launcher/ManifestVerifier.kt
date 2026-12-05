package app.preschool.launcher

import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import java.security.MessageDigest
import java.util.Base64

/** Checks update manifests against the Ed25519 public key built into the app. */
object ManifestVerifier {
    fun verify(body: ByteArray, signatureBase64: String, publicKeyHex: String): Boolean {
        if (publicKeyHex.length != 64) return false
        return try {
            val key = Ed25519PublicKeyParameters(hex(publicKeyHex), 0)
            val sig = Base64.getDecoder().decode(signatureBase64.trim())
            Ed25519Signer().run {
                init(false, key)
                update(body, 0, body.size)
                verifySignature(sig)
            }
        } catch (e: Exception) { false }
    }

    fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun hex(s: String) = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}
