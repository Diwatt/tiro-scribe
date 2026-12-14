package expo.modules.securerecorder

import java.io.File

/**
 * Finds the recorded files stored on disk of one directory that match a
 * session prefix: the boot sweep reads this list to shred the files no
 * encounter references anymore. A directory the app never recorded into
 * answers an empty map. ISOMORPHIC: matches the Swift RecordedFileFinder.
 */
internal class RecordedFileFinder(private val directory: File) {

  private companion object {
    private const val RECORDED_EXTENSION = ".dat"
  }

  /** Every `<prefix>*.dat` recorded file of the directory, by its size on disk. */
  internal fun find(prefix: String): Map<String, Long> {
    if (!directory.isDirectory) {
      return emptyMap()
    }

    val recordedFiles = directory.listFiles { file -> isRecordedFile(file, prefix) } ?: return emptyMap()
    val filesByPath = linkedMapOf<String, Long>()
    for (file in recordedFiles.sortedBy { storedFile -> storedFile.absolutePath }) {
      filesByPath[file.absolutePath] = file.length()
    }

    return filesByPath
  }

  private fun isRecordedFile(file: File, prefix: String): Boolean {
    val matchesSessionPrefix = file.name.startsWith(prefix)
    val isEncryptedRecording = file.name.endsWith(RECORDED_EXTENSION)

    return file.isFile && matchesSessionPrefix && isEncryptedRecording
  }
}
