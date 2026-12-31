import { AudioFormat } from '@/Core/AudioFormat';
import { ScenarioException } from '../Exception/ScenarioException';

/** WavHeader - the RIFF/WAVE layout of a pack file. The pack script
 * writes 16 kHz mono 16-bit PCM, the only format the scenario loader accepts. */
export class WavHeader {
    public static readonly PCM_FORMAT = 1;
    public static readonly BITS_PER_SAMPLE = 16;
    public static readonly NB_CHANNELS_MONO = 1;
    public static readonly SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;
    public static readonly BYTES_PER_SAMPLE = WavHeader.BITS_PER_SAMPLE / 8;
    private static readonly RIFF_HEADER_BYTES = 12;
    private static readonly CHUNK_HEADER_BYTES = 8;

    private constructor(
        public readonly audioFormat: number,
        public readonly nbChannels: number,
        public readonly sampleRateHz: number,
        public readonly bitsPerSample: number,
        public readonly dataOffset: number,
        public readonly dataSizeBytes: number,
    ) {}

    /** @throws {ScenarioException} When no data chunk is found. */
    public static fromBytes(bytes: Uint8Array): WavHeader {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let offset = WavHeader.RIFF_HEADER_BYTES;
        let audioFormat = 0;
        let nbChannels = 0;
        let sampleRateHz = 0;
        let bitsPerSample = 0;

        while (offset + WavHeader.CHUNK_HEADER_BYTES <= bytes.byteLength) {
            const chunkId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
            const chunkSize = view.getUint32(offset + 4, true);

            if (chunkId === 'fmt ') {
                audioFormat = view.getUint16(offset + 8, true);
                nbChannels = view.getUint16(offset + 10, true);
                sampleRateHz = view.getUint32(offset + 12, true);
                bitsPerSample = view.getUint16(offset + 22, true);
            } else if (chunkId === 'data') {
                return new WavHeader(
                    audioFormat,
                    nbChannels,
                    sampleRateHz,
                    bitsPerSample,
                    offset + WavHeader.CHUNK_HEADER_BYTES,
                    chunkSize,
                );
            }

            offset += WavHeader.CHUNK_HEADER_BYTES + chunkSize + (chunkSize % 2);
        }

        throw new ScenarioException('WAV file has no data chunk', 'INVALID_WAV_FILE');
    }

    /** The duration the PCM bytes carry at the pack's fixed format (32 bytes per ms). */
    public static getDurationMsOfPcmBytes(nbPcmBytes: number): number {
        const bytesPerMs = AudioFormat.SAMPLES_PER_MS * WavHeader.BYTES_PER_SAMPLE;

        return Math.round(nbPcmBytes / bytesPerMs);
    }

    public getDurationMs(): number {
        return WavHeader.getDurationMsOfPcmBytes(this.dataSizeBytes);
    }

    public isSupportedFormat(): boolean {
        return (
            this.audioFormat === WavHeader.PCM_FORMAT &&
            this.nbChannels === WavHeader.NB_CHANNELS_MONO &&
            this.sampleRateHz === WavHeader.SAMPLE_RATE_HZ &&
            this.bitsPerSample === WavHeader.BITS_PER_SAMPLE
        );
    }
}
