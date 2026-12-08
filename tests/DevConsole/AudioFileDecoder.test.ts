jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { AppLogger } from '@/Core/AppLogger';
import { TimeRange } from '@/DevConsole/Value/TimeRange';
import { AudioFileDecoder } from '@/DevConsole/Ingest/AudioFileDecoder';

const createLogger = (): AppLogger =>
    ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as AppLogger;

const createDecoder = (
    pcm: Float32Array,
): { decoder: AudioFileDecoder; readBytes: jest.Mock; decode: jest.Mock } => {
    const readBytes = jest.fn().mockResolvedValue(new Uint8Array(8));
    const decode = jest.fn().mockReturnValue(pcm);
    const logger = createLogger();
    const decoder = new AudioFileDecoder(logger, { readBytes } as never, { decode } as never);
    return { decoder, readBytes, decode };
};

describe('AudioFileDecoder', () => {
    describe('decodeRange', () => {
        it('returns the samples of the time range', async () => {
            const fileSamples = Float32Array.from({ length: 32_000 }, (_, index) => index / 32_000);
            const { decoder } = createDecoder(fileSamples);

            const rangeSamples = await decoder.decodeRange('/audio/file.wav', new TimeRange(1000, 2000));

            expect(rangeSamples.length).toBe(16_000);
            expect(rangeSamples[0]).toBe(fileSamples[16_000]);
            expect((decoder as unknown as { logger: AppLogger }).logger.warn).not.toHaveBeenCalled();
        });

        it('rejects a range starting beyond the available samples', async () => {
            const { decoder } = createDecoder(Float32Array.from({ length: 1_000 }, () => 0));

            await expect(decoder.decodeRange('/audio/file.wav', new TimeRange(1000, 2000))).rejects.toThrow(
                'Range starts at sample 16000 but audio only has 1000 samples',
            );
        });

        it('truncates the range at the end of the file and warns when most of it is missing', async () => {
            const fileSamples = Float32Array.from({ length: 20_000 }, (_, index) => index / 20_000);
            const { decoder } = createDecoder(fileSamples);
            const warn = (decoder as unknown as { logger: AppLogger }).logger.warn;

            const rangeSamples = await decoder.decodeRange('/audio/file.wav', new TimeRange(1000, 2000));

            expect(rangeSamples.length).toBe(4_000);
            expect(warn).toHaveBeenCalledTimes(1);
        });
    });

    describe('decodeFile', () => {
        it('reads the file bytes and decodes them', async () => {
            const { decoder, readBytes, decode } = createDecoder(Float32Array.from([0.5]));

            const samples = await decoder.decodeFile('/audio/file.wav');

            expect(readBytes).toHaveBeenCalledWith('/audio/file.wav');
            expect(decode).toHaveBeenCalledWith(expect.any(Uint8Array), '/audio/file.wav');
            expect(samples).toEqual(Float32Array.from([0.5]));
        });
    });
});
