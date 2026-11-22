package app.labelcheck.labelai

import expo.modules.kotlin.exception.CodedException

/**
 * The strings this module shares with its TypeScript binding (modules/label-ai/index.ts).
 * Nothing connects the two at compile time, so tests/label-ai-contract.test.ts reads both sources
 * and fails when they drift. Every value the JS side can observe is declared here, once.
 */
internal object Contract {
  const val MODULE_NAME = "LabelAi"
  const val EVENT_DOWNLOAD = "onDownloadProgress"

  const val STATUS_READY = "ready"
  const val STATUS_DOWNLOADABLE = "downloadable"
  const val STATUS_DOWNLOADING = "downloading"
  const val STATUS_UNAVAILABLE = "unavailable"

  const val TARGET_ON_DEVICE = "on-device"
  const val TARGET_CLOUD = "cloud"

  // Keys of the map generate() resolves with.
  const val RESULT_TEXT = "text"
  const val RESULT_RAN_ON = "ranOn"

  // Keys of the map recognizeText() resolves with.
  const val OCR_TEXT = "text"
  const val OCR_BLOCKS = "blocks"

  // Keys of the onDownloadProgress event payload.
  const val EVENT_BYTES_DOWNLOADED = "bytesDownloaded"
  const val EVENT_BYTES_TO_DOWNLOAD = "bytesToDownload"

  const val ERR_ON_DEVICE_UNAVAILABLE = "ERR_ON_DEVICE_UNAVAILABLE"
  const val ERR_ON_DEVICE_REJECTED = "ERR_ON_DEVICE_REJECTED"
  const val ERR_GENERATE_FAILED = "ERR_GENERATE_FAILED"
  const val ERR_EMPTY_ANSWER = "ERR_EMPTY_ANSWER"
  const val ERR_STATUS_FAILED = "ERR_STATUS_FAILED"
  const val ERR_DOWNLOAD_FAILED = "ERR_DOWNLOAD_FAILED"
  const val ERR_BAD_ARGUMENT = "ERR_BAD_ARGUMENT"
  const val ERR_IMAGE_UNREADABLE = "ERR_IMAGE_UNREADABLE"
  const val ERR_OCR_FAILED = "ERR_OCR_FAILED"
}

/** The only exception this module rejects with; [code] is always a Contract ERR_ value. */
internal class LabelAiException(code: String, message: String, cause: Throwable? = null) :
  CodedException(code, message, cause)

private const val MAX_CHAIN = 8

/** Every throwable in the chain, verbatim: class name and message, outermost first. */
internal fun describe(t: Throwable): String {
  val parts = mutableListOf<String>()
  var cur: Throwable? = t
  var depth = 0
  while (cur != null && depth < MAX_CHAIN) {
    parts.add("${cur.javaClass.name}: ${cur.message}")
    cur = if (cur.cause === cur) null else cur.cause
    depth++
  }
  return parts.joinToString(" <- caused by ")
}

/** True when any class name in the cause chain contains [fragment]. */
internal fun chainHas(t: Throwable, fragment: String): Boolean {
  var cur: Throwable? = t
  var depth = 0
  while (cur != null && depth < MAX_CHAIN) {
    if (cur.javaClass.name.contains(fragment)) return true
    cur = if (cur.cause === cur) null else cur.cause
    depth++
  }
  return false
}
