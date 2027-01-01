import QuickCrypto, { Buffer } from 'react-native-quick-crypto';
import { SecureRecorder } from 'secure-recorder';
import { Container } from '@/Core/Container';
import { WavHeader } from '@/Scenario/Value/WavHeader';
import { AudioFileReader } from '../Ingest/AudioFileReader';
import { AssertionResult } from './AssertionResult';

/**
 * Asserts the decrypted capture of one encounter is EXACTLY the data channel of the fixture WAV:
 * same byte count and same SHA-256, no tolerance. The synthetic microphone pushes the raw PCM,
 * so the equality holds by construction - a mismatch means a truncated capture.
 */
export class CaptureAssertion {
    public constructor(
        private readonly expectedData: Uint8Array,
        private readonly capturedChunks: readonly Uint8Array[],
    ) {}

    public evaluate(): AssertionResult[] {
        return [this.assertByteCount(), this.assertSha256()];
    }

    /** Reads the fixture WAV duration in milliseconds from its header. */
    public static async readFixtureDurationMs(wavPath: string): Promise<number> {
        const bytes = await Container.get(AudioFileReader).readBytes(wavPath);

        return WavHeader.fromBytes(bytes).getDurationMs();
    }

    /** Reads the raw PCM the fixture WAV carries: the data chunk bytes, header stripped. */
    public static async readFixturePcm(wavPath: string): Promise<Uint8Array> {
        const bytes = await Container.get(AudioFileReader).readBytes(wavPath);
        const header = WavHeader.fromBytes(bytes);

        return bytes.slice(header.dataOffset, header.dataOffset + header.dataSizeBytes);
    }

    /** Decrypts every recording of one encounter back into its raw PCM chunks. */
    public static async decryptRecordings(encryptedPaths: readonly string[]): Promise<readonly Uint8Array[]> {
        const chunks: Uint8Array[] = [];
        for (const encryptedPath of encryptedPaths) {
            const reader = await SecureRecorder.openDecryptedStream(encryptedPath);
            try {
                for await (const chunk of reader) {
                    chunks.push(chunk.data);
                }
            } finally {
                await reader.close();
            }
        }

        return chunks;
    }

    private assertByteCount(): AssertionResult {
        const nbCapturedBytes = CaptureAssertion.getNbBytes(this.capturedChunks);
        const isTruncated = nbCapturedBytes !== this.expectedData.length;

        return new AssertionResult(
            'captureByteCount',
            !isTruncated,
            isTruncated
                ? `capture truncated: expected ${this.expectedData.length} bytes from the wav data channel, captured ${nbCapturedBytes}`
                : `${nbCapturedBytes} bytes`,
        );
    }

    private assertSha256(): AssertionResult {
        const expectedSha256 = CaptureAssertion.getSha256([this.expectedData]);
        const capturedSha256 = CaptureAssertion.getSha256(this.capturedChunks);

        return new AssertionResult(
            'captureSha256',
            expectedSha256 === capturedSha256,
            `wav ${expectedSha256}, captured ${capturedSha256}`,
        );
    }

    private static getNbBytes(chunks: readonly Uint8Array[]): number {
        return chunks.reduce((nbBytes, chunk) => nbBytes + chunk.length, 0);
    }

    private static getSha256(chunks: readonly Uint8Array[]): string {
        const hash = QuickCrypto.createHash('sha256');
        for (const chunk of chunks) {
            hash.update(Buffer.from(chunk));
        }

        return hash.digest('hex');
    }
}
