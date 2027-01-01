jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { WavHeader } from '@/Scenario/Value/WavHeader';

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

interface WavHeaderFields {
    readonly audioFormat: number;
    readonly nbChannels: number;
    readonly sampleRateHz: number;
    readonly bitsPerSample: number;
}

const DEFAULT_WAV_HEADER_FIELDS: WavHeaderFields = {
    audioFormat: 1,
    nbChannels: 1,
    sampleRateHz: 16_000,
    bitsPerSample: 16,
};

/** RIFF header, a `fmt ` chunk, an optional odd-sized `LIST` chunk, then an empty `data` chunk. */
const buildWavHeaderBytes = (fields: Partial<WavHeaderFields> = {}, oddListChunkSize = 0): Uint8Array => {
    const header = { ...DEFAULT_WAV_HEADER_FIELDS, ...fields };
    const listChunkBytes = oddListChunkSize > 0 ? 8 + oddListChunkSize + 1 : 0;
    const bytes = new Uint8Array(44 + listChunkBytes + 16);
    const view = new DataView(bytes.buffer);
    const writeAscii = (offset: number, text: string): void => {
        for (let index = 0; index < text.length; index++) {
            view.setUint8(offset + index, text.charCodeAt(index));
        }
    };

    writeAscii(0, 'RIFF');
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, header.audioFormat, true);
    view.setUint16(22, header.nbChannels, true);
    view.setUint32(24, header.sampleRateHz, true);
    view.setUint16(34, header.bitsPerSample, true);
    let offset = 36;
    if (oddListChunkSize > 0) {
        writeAscii(offset, 'LIST');
        view.setUint32(offset + 4, oddListChunkSize, true);
        offset += listChunkBytes;
    }
    writeAscii(offset, 'data');
    view.setUint32(offset + 4, 0, true);

    return bytes;
};

describe('WavHeader', () => {
    it('reads the data offset and accepts the pack format', () => {
        const header = WavHeader.fromBytes(makeWavBytes(1, 16_000, 16_000));

        expect(header.dataOffset).toBe(44);
        expect(header.isSupportedFormat()).toBe(true);
        expect(header.dataSizeBytes).toBe(32_000);
    });

    it('rejects a sample rate other than 16 kHz', () => {
        const header = WavHeader.fromBytes(makeWavBytes(1, 44_100, 16_000));

        expect(header.isSupportedFormat()).toBe(false);
    });

    it('rejects stereo or 24-bit layouts', () => {
        expect(WavHeader.fromBytes(makeWavBytes(2, 16_000, 16_000)).isSupportedFormat()).toBe(false);
    });

    it('reads the fmt fields and the data offset', () => {
        const header = WavHeader.fromBytes(buildWavHeaderBytes({ nbChannels: 2, sampleRateHz: 44_100 }));

        expect(header.nbChannels).toBe(2);
        expect(header.sampleRateHz).toBe(44_100);
        expect(header.bitsPerSample).toBe(16);
        expect(header.dataOffset).toBe(44);
        expect(header.dataSizeBytes).toBe(0);
    });

    it('skips the pad byte after an odd-sized chunk', () => {
        const header = WavHeader.fromBytes(buildWavHeaderBytes({}, 3));

        expect(header.dataOffset).toBe(44 + 8 + 3 + 1);
    });

    it('throws when the file carries no data chunk', () => {
        expect(() => WavHeader.fromBytes(new Uint8Array(20))).toThrow(ScenarioException);
        expect(() => WavHeader.fromBytes(buildWavHeaderBytes().subarray(0, 36))).toThrow(ScenarioException);
    });

    it('is PCM for audio format 1 only', () => {
        expect(WavHeader.fromBytes(buildWavHeaderBytes()).isPcm()).toBe(true);
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ audioFormat: 3 })).isPcm()).toBe(false);
    });

    it('supports 16-bit samples only', () => {
        expect(WavHeader.fromBytes(buildWavHeaderBytes()).hasSupportedBitDepth()).toBe(true);
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ bitsPerSample: 24 })).hasSupportedBitDepth()).toBe(false);
    });

    it('accepts mono and stereo only', () => {
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ nbChannels: 1 })).isMonoOrStereo()).toBe(true);
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ nbChannels: 2 })).isMonoOrStereo()).toBe(true);
        expect(WavHeader.fromBytes(buildWavHeaderBytes({ nbChannels: 6 })).isMonoOrStereo()).toBe(false);
    });

    it('converts 32 000 PCM bytes to one second and half that count to 500 ms', () => {
        expect(WavHeader.getDurationMsOfPcmBytes(32_000)).toBe(1000);
        expect(WavHeader.getDurationMsOfPcmBytes(16_000)).toBe(500);
    });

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
