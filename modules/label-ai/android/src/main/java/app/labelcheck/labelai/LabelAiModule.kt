package app.labelcheck.labelai

import com.google.firebase.FirebaseApp
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.FirebaseAI
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException

/**
 * The on-device output budget, in tokens. An extraction answer is a short JSON list of ingredient
 * names (`{"ingredients": [...]}`): a 40-ingredient label is a few hundred tokens, so 1024 fits it
 * comfortably with room for long botanical names. Kept modest on purpose: the on-device model's
 * input and output share one token capacity (about 4096 per request; ML Kit genai-prompt's
 * getTokenLimit() fallback), and the input stays small through Remote Config
 * `ondevice_max_chars`; a modest budget also caps how long a runaway answer keeps the phone busy.
 * The cloud model ignores OnDeviceConfig. UNMEASURED: this value and the input budget must be
 * measured together on the owner's Galaxy S26 Ultra (a long label must neither be refused nor
 * have its answer cut off).
 */
private const val ON_DEVICE_MAX_OUTPUT_TOKENS = 1024

/** Asks the cloud model for JSON output when the caller expects JSON (generate's responseJson). */
private const val JSON_MIME_TYPE = "application/json"

/**
 * Firebase AI Logic and ML Kit text recognition on Android, for Label Check.
 *
 * AI: one call per target. Routing (on-device first, cloud only when allowed) is the JS adapter's
 * job (src/ai); this module runs the call it is asked to run and reports where it actually ran,
 * from GenerateContentResponse.inferenceSource, never from the target it was given.
 *
 * It uses the default FirebaseApp that React Native Firebase shares and never installs an App Check
 * provider itself: @react-native-firebase/app-check does that once, and firebase-ai uses it.
 *
 * Every rejection is a LabelAiException carrying a Contract ERR_ code.
 */
@OptIn(PublicPreviewAPI::class)
class LabelAiModule : Module() {

  private fun model(mode: InferenceMode, cloudModel: String, system: String?, json: Boolean): GenerativeModel =
    FirebaseAI.getInstance(FirebaseApp.getInstance(), GenerativeBackend.googleAI()).generativeModel(
      modelName = cloudModel,
      // JSON mode is a cloud request option; the on-device model gets the ask from the prompt only.
      generationConfig = if (json && mode == InferenceMode.ONLY_IN_CLOUD) {
        generationConfig { responseMimeType = JSON_MIME_TYPE }
      } else {
        null
      },
      systemInstruction = system?.takeIf { it.isNotEmpty() }?.let { s -> content { text(s) } },
      // Positional (mode, maxOutputTokens): the secret scanner reads "…Tokens = NAME" as a secret.
      onDeviceConfig = OnDeviceConfig(mode, ON_DEVICE_MAX_OUTPUT_TOKENS),
    )

  /** onDeviceExtension is non-null whenever firebase-ai-ondevice is on the classpath and the mode is not cloud-only. */
  private fun extension(cloudModel: String) =
    model(InferenceMode.ONLY_ON_DEVICE, cloudModel, null, false).onDeviceExtension
      ?: throw LabelAiException(
        Contract.ERR_ON_DEVICE_UNAVAILABLE,
        "GenerativeModel.onDeviceExtension is null: firebase-ai-ondevice is not on the classpath",
      )

  private fun modeFor(target: String): InferenceMode = when (target) {
    Contract.TARGET_ON_DEVICE -> InferenceMode.ONLY_ON_DEVICE
    Contract.TARGET_CLOUD -> InferenceMode.ONLY_IN_CLOUD
    else -> throw LabelAiException(Contract.ERR_BAD_ARGUMENT, "Unknown target: $target")
  }

  /** Read from the SDK, never assumed; an inference source this code does not know is an error. */
  private fun ranOn(source: InferenceSource): String = when (source) {
    InferenceSource.ON_DEVICE -> Contract.TARGET_ON_DEVICE
    InferenceSource.IN_CLOUD -> Contract.TARGET_CLOUD
    else -> throw LabelAiException(Contract.ERR_GENERATE_FAILED, "Unknown inference source: $source")
  }

  private fun generateError(target: String, t: Throwable): LabelAiException = when {
    t is LabelAiException -> t
    target == Contract.TARGET_ON_DEVICE && chainHas(t, "OnDeviceNotAvailable") ->
      LabelAiException(Contract.ERR_ON_DEVICE_UNAVAILABLE, describe(t), t)
    target == Contract.TARGET_ON_DEVICE && chainHas(t, "OnDeviceInvalidRequest") ->
      LabelAiException(Contract.ERR_ON_DEVICE_REJECTED, describe(t), t)
    else -> LabelAiException(Contract.ERR_GENERATE_FAILED, describe(t), t)
  }

  /** Runs [block]; a failure that is not already coded becomes [code]. Cancellation passes through. */
  private inline fun <T> coded(code: String, block: () -> T): T = try {
    block()
  } catch (e: CancellationException) {
    throw e
  } catch (e: LabelAiException) {
    throw e
  } catch (e: Exception) {
    throw LabelAiException(code, describe(e), e)
  }

  override fun definition() = ModuleDefinition {
    Name(Contract.MODULE_NAME)
    Events(Contract.EVENT_DOWNLOAD)

    AsyncFunction("status") Coroutine { cloudModel: String ->
      val status = coded(Contract.ERR_STATUS_FAILED) { extension(cloudModel).checkStatus() }
      when (status) {
        OnDeviceModelStatus.AVAILABLE -> Contract.STATUS_READY
        OnDeviceModelStatus.DOWNLOADABLE -> Contract.STATUS_DOWNLOADABLE
        OnDeviceModelStatus.DOWNLOADING -> Contract.STATUS_DOWNLOADING
        else -> Contract.STATUS_UNAVAILABLE
      }
    }

    // Resolves when the model download completes; progress arrives as onDownloadProgress events.
    AsyncFunction("download") Coroutine { cloudModel: String ->
      var failure: Throwable? = null
      coded(Contract.ERR_DOWNLOAD_FAILED) {
        extension(cloudModel).download().collect { s ->
          when (s) {
            is DownloadStatus.DownloadStarted -> sendEvent(
              Contract.EVENT_DOWNLOAD,
              mapOf(Contract.EVENT_BYTES_TO_DOWNLOAD to s.bytesToDownload, Contract.EVENT_BYTES_DOWNLOADED to 0L),
            )
            is DownloadStatus.DownloadInProgress -> sendEvent(
              Contract.EVENT_DOWNLOAD,
              mapOf(Contract.EVENT_BYTES_DOWNLOADED to s.totalBytesDownloaded),
            )
            is DownloadStatus.DownloadFailed -> failure = s.exception
            else -> Unit
          }
        }
      }
      failure?.let { throw LabelAiException(Contract.ERR_DOWNLOAD_FAILED, describe(it), it) }
      null
    }

    AsyncFunction("generate") Coroutine { target: String, prompt: String, system: String, cloudModel: String, responseJson: Boolean ->
      val mode = modeFor(target)
      // Reading the answer is inside the try too: response.text can fail on a blocked or
      // malformed answer, and every failure here must leave with a Contract code.
      try {
        val response = model(mode, cloudModel, system, responseJson).generateContent(prompt)
        val text = response.text
        if (text.isNullOrBlank()) {
          throw LabelAiException(Contract.ERR_EMPTY_ANSWER, "The model returned no text (target $target)")
        }
        mapOf(Contract.RESULT_TEXT to text, Contract.RESULT_RAN_ON to ranOn(response.inferenceSource))
      } catch (e: CancellationException) {
        throw e
      } catch (e: Exception) {
        throw generateError(target, e)
      }
    }

    AsyncFunction("recognizeText") Coroutine { imageUri: String ->
      val context = appContext.reactContext
        ?: throw LabelAiException(Contract.ERR_OCR_FAILED, "No React context: the app is shutting down")
      TextReader.read(context, imageUri)
    }
  }
}
