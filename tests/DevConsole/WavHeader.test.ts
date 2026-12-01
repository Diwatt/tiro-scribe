import { WavHeader } from '@/DevConsole/Ingest/WavHeader';

/** A minimal pcm16 RIFF/WAVE buffer carrying the given layout and sample count. */
const makeWavBytes = (nbChannels: number, sampleRateHz: number, nbSamples: number): Uint8Array => {
    const bytesPerSample = 2;
    const dataSizeBytes = nbSamples * bytesPerSample * nbChannels;
    const bytes = new Uint8Array(44 + dataSizeBytes);
    const view = new DataView(bytes.buffer);
    const writeChunkId = (offset: number, id: string): void => {
        for (let index = 0; index < 4; index += 1) {
            bytes[offset + index] = id.charCodeAt(index);
        }
    };

    writeChunkId(0, 'RIFF');
    view.setUint32(4, bytes.length - 8, true);
    writeChunkId(8, 'WAVE');
    writeChunkId(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, WavHeader.PCM_FORMAT, true);
    view.setUint16(22, nbChannels, true);
    view.setUint32(24, sampleRateHz, true);
    view.setUint32(28, sampleRateHz * bytesPerSample * nbChannels, true);
    view.setUint16(32, bytesPerSample * nbChannels, true);
    view.setUint16(34, WavHeader.BITS_PER_SAMPLE, true);
    writeChunkId(36, 'data');
    view.setUint32(40, dataSizeBytes, true);

    return bytes;
};

describe('WavHeader.getDurationMs', () => {
    it('reads one second from 16,000 mono samples at 16 kHz', () => {
        const header = WavHeader.fromBytes(makeWavBytes(1, 16_000, 16_000));

        expect(header.getDurationMs()).toBe(1000);
    });

    it('reads half a second from 16,000 bytes of pcm16 mono (no byte/sample confusion)', () => {
        const header = WavHeader.fromBytes(makeWavBytes(1, 16_000, 8_000));

        expect(header.getDurationMs()).toBe(500);
    });

    it('halves the duration of the same byte count in stereo', () => {
        const header = WavHeader.fromBytes(makeWavBytes(2, 16_000, 8_000));

        expect(header.getDurationMs()).toBe(500);
    });

    it('rounds a fractional millisecond duration', () => {
        const header = WavHeader.fromBytes(makeWavBytes(1, 16_000, 3_000));

        expect(header.getDurationMs()).toBe(188);
    });
});
