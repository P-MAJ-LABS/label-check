package app.labelcheck.labelai

import android.content.Context
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await

/**
 * Label photo → text with ML Kit Text Recognition v2 (Latin script, bundled model), on the phone.
 * No network: the model ships in the APK. Reads a file:// or content:// URI and deletes nothing;
 * the caller owns the file. A photo with no readable text resolves with empty text and no blocks:
 * what to tell the person is src/ocr's call, not this module's.
 */
internal object TextReader {
  private val SCHEMES = setOf("file", "content")

  /** The whole recognised text (ML Kit's reading order) and each text block's text, in order. */
  suspend fun read(context: Context, imageUri: String): Map<String, Any> {
    val uri = Uri.parse(imageUri)
    if (uri.scheme !in SCHEMES) {
      throw LabelAiException(
        Contract.ERR_BAD_ARGUMENT,
        "recognizeText needs a file:// or content:// URI, got scheme '${uri.scheme}'",
      )
    }
    // fromFilePath goes through the ContentResolver, so it reads both schemes, and applies the
    // EXIF rotation, so a portrait photo is not read sideways.
    val image = try {
      InputImage.fromFilePath(context, uri)
    } catch (e: IOException) {
      throw LabelAiException(Contract.ERR_IMAGE_UNREADABLE, describe(e), e)
    } catch (e: SecurityException) {
      throw LabelAiException(Contract.ERR_IMAGE_UNREADABLE, describe(e), e)
    }
    val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    try {
      val result = recognizer.process(image).await()
      return mapOf(
        Contract.OCR_TEXT to result.text,
        Contract.OCR_BLOCKS to result.textBlocks.map { it.text },
      )
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      throw LabelAiException(Contract.ERR_OCR_FAILED, describe(e), e)
    } finally {
      recognizer.close()
    }
  }
}
