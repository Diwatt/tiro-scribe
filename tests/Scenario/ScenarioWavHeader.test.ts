jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { ScenarioWavHeader } from '@/Scenario/Value/ScenarioWavHeader';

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
    view.setUint16(20, ScenarioWavHeader.PCM_FORMAT, true);
    view.setUint16(22, nbChannels, true);
    view.setUint32(24, sampleRateHz, true);
    view.setUint32(28, sampleRateHz * bytesPerSample * nbChannels, true);
    view.setUint16(32, bytesPerSample * nbChannels, true);
    view.setUint16(34, ScenarioWavHeader.BITS_PER_SAMPLE, true);
    writeChunkId(36, 'data');
    view.setUint32(40, dataSizeBytes, true);

    return bytes;
};

describe('ScenarioWavHeader', () => {
    it('reads the data offset and accepts the pack format', () => {
        const header = ScenarioWavHeader.fromBytes(makeWavBytes(1, 16_000, 16_000));

        expect(header.dataOffset).toBe(44);
        expect(header.isSupportedFormat()).toBe(true);
        expect(header.dataSizeBytes).toBe(32_000);
    });

    it('rejects a sample rate other than 16 kHz', () => {
        const header = ScenarioWavHeader.fromBytes(makeWavBytes(1, 44_100, 16_000));

        expect(header.isSupportedFormat()).toBe(false);
    });

    it('rejects stereo or 24-bit layouts', () => {
        expect(ScenarioWavHeader.fromBytes(makeWavBytes(2, 16_000, 16_000)).isSupportedFormat()).toBe(false);
    });

    it('throws when the file carries no data chunk', () => {
        expect(() => ScenarioWavHeader.fromBytes(new Uint8Array(20))).toThrow(ScenarioException);
    });

    it('converts 32 000 PCM bytes to one second and half that count to 500 ms', () => {
        expect(ScenarioWavHeader.getDurationMsOfPcmBytes(32_000)).toBe(1000);
        expect(ScenarioWavHeader.getDurationMsOfPcmBytes(16_000)).toBe(500);
    });
});
