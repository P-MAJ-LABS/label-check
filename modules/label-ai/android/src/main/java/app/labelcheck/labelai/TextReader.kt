package app.labelcheck.labelai

import android.content.ContentResolver
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.ExifInterface
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.IOException
import java.io.InputStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await

/**
 * The longest side, in pixels, a photo is decoded at. A phone camera photo is 12 to 200
 * megapixels; decoded at full size a 50 MP photo is a 200 MB bitmap, which can exhaust the heap.
 * Label text stays far above ML Kit's minimum character size (about 16 px tall) at 2560 px, so
 * the photo is subsampled (by powers of two, at decode time, so the full bitmap never exists).
 */
private const val MAX_SIDE_PX = 2560

/**
 * Label photo → text with ML Kit Text Recognition v2 (Latin script, bundled model), on the phone.
 * No network: the model ships in the APK. Reads a file:// or content:// URI and deletes nothing;
 * the caller owns the file. A photo with no readable text resolves with empty text and no blocks:
 * what to tell the person is src/ocr's call, not this module's.
 *
 * Failures: a URI that is not file:// or content:// is ERR_BAD_ARGUMENT; anything that stops the
 * photo from being opened or decoded (missing file, revoked permission, malformed URI, not an
 * image, out of memory while decoding) is ERR_IMAGE_UNREADABLE; ML Kit failing on a decoded photo
 * is ERR_OCR_FAILED.
 */
internal object TextReader {
  private val SCHEMES = setOf(ContentResolver.SCHEME_FILE, ContentResolver.SCHEME_CONTENT)

  /** The whole recognised text (ML Kit's reading order) and each text block's text, in order. */
  suspend fun read(context: Context, imageUri: String): Map<String, Any> {
    val uri = Uri.parse(imageUri)
    if (uri.scheme !in SCHEMES) {
      throw LabelAiException(
        Contract.ERR_BAD_ARGUMENT,
        "recognizeText needs a file:// or content:// URI, got scheme '${uri.scheme}'",
      )
    }
    val image = try {
      decode(context.contentResolver, uri)
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      throw LabelAiException(Contract.ERR_IMAGE_UNREADABLE, describe(e), e)
    } catch (e: OutOfMemoryError) {
      // The one Error handled: the failed allocation is the bitmap itself, so nothing is left
      // half-built, and the person can retake the photo. Subsampling makes this unlikely.
      throw LabelAiException(Contract.ERR_IMAGE_UNREADABLE, describe(e), e)
    }
    val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    try {
      val result = recognizer.process(image.input).await()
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
      image.bitmap.recycle()
    }
  }

  private class Decoded(val bitmap: Bitmap, val input: InputImage)

  /** Decodes the photo subsampled to at most MAX_SIDE_PX, upright per its EXIF orientation. */
  private fun decode(resolver: ContentResolver, uri: Uri): Decoded {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open(resolver, uri).use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("The file is not an image")
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sample > MAX_SIDE_PX) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    val bitmap = open(resolver, uri).use { BitmapFactory.decodeStream(it, null, options) }
      ?: throw IOException("The image could not be decoded")
    val rotation = open(resolver, uri).use { rotationOf(ExifInterface(it)) }
    return Decoded(bitmap, InputImage.fromBitmap(bitmap, rotation))
  }

  private fun open(resolver: ContentResolver, uri: Uri): InputStream =
    resolver.openInputStream(uri) ?: throw IOException("The content provider returned no stream")

  /** Degrees to turn the bitmap clockwise so the label reads upright (0 when EXIF says nothing). */
  private fun rotationOf(exif: ExifInterface): Int =
    when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
      ExifInterface.ORIENTATION_ROTATE_90 -> 90
      ExifInterface.ORIENTATION_ROTATE_180 -> 180
      ExifInterface.ORIENTATION_ROTATE_270 -> 270
      else -> 0
    }
}
