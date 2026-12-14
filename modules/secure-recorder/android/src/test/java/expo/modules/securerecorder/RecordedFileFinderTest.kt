package expo.modules.securerecorder

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File

/**
 * Tests for RecordedFileFinder
 *
 * ISOMORPHIC: These tests mirror the iOS RecordedFileFinderTests
 * to ensure identical behavior across platforms.
 */
class RecordedFileFinderTest {

  private lateinit var tempDir: File

  @Before
  fun setUp() {
    tempDir = File(System.getProperty("java.io.tmpdir"), "secure-recorder-finder-test-${System.currentTimeMillis()}")
    tempDir.mkdirs()
  }

  @After
  fun tearDown() {
    tempDir.deleteRecursively()
  }

  @Test
  fun testFindsOnlyDatFilesOfTheSessionPrefix() {
    File(tempDir, "encounter-abc.dat").apply { writeBytes(ByteArray(16)) }
    File(tempDir, "encounter-def.dat").apply { writeBytes(ByteArray(32)) }
    File(tempDir, "voice-calibration-1.dat").apply { writeBytes(ByteArray(8)) }
    File(tempDir, "encounter-plain.txt").apply { writeBytes(ByteArray(4)) }

    val filesByPath = RecordedFileFinder(tempDir).find("encounter")

    assertEquals(2, filesByPath.size)
    assertEquals(16L, filesByPath[File(tempDir, "encounter-abc.dat").absolutePath])
    assertEquals(32L, filesByPath[File(tempDir, "encounter-def.dat").absolutePath])
  }

  @Test
  fun testFindsNothingOnMissingDirectory() {
    val filesByPath = RecordedFileFinder(File(tempDir, "does-not-exist")).find("encounter")

    assertTrue(filesByPath.isEmpty())
  }
}
