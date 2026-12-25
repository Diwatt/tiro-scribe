import { requireOptionalNativeModule } from 'expo-modules-core';
import { TiroDsp, TiroDspUnavailableException } from 'tiro-dsp';

jest.mock('expo-modules-core', () => ({
    requireOptionalNativeModule: jest.fn(),
}));

describe('TiroDsp', () => {
    const mockNative = {
        measureVoicePeriodicityDb: jest.fn(),
        measureHighFrequencyEnergyRatioDb: jest.fn(),
        computeMelFilterBank: jest.fn(),
        computeLogMelSpectrogram: jest.fn(),
        splitVoiceprintsInTwoVoices: jest.fn(),
    };

    beforeEach(() => {
        jest.mocked(requireOptionalNativeModule).mockReturnValue(mockNative);
    });

    it('resolves the native module once and caches it', async () => {
        mockNative.measureVoicePeriodicityDb.mockResolvedValue(12.5);
        const facade = new TiroDsp();

        await facade.measureVoicePeriodicityDb(new Float32Array([0.25]), 16000, true);
        await facade.measureVoicePeriodicityDb(new Float32Array([0.25]), 16000, true);

        expect(requireOptionalNativeModule).toHaveBeenCalledTimes(1);
        expect(requireOptionalNativeModule).toHaveBeenCalledWith('TiroDsp');
    });

    it('forwards a zero-copy samples byte view and the voiced flag', async () => {
        mockNative.measureVoicePeriodicityDb.mockResolvedValue(12.5);
        const samples = new Float32Array([0.25, -0.5, 0.75]);

        const value = await new TiroDsp().measureVoicePeriodicityDb(samples, 16000, true);

        expect(value).toBe(12.5);
        const [buffer, sampleRateHz, hasVoicedFrame] = mockNative.measureVoicePeriodicityDb.mock.calls[0];
        expect(buffer).toBeInstanceOf(Uint8Array);
        expect(buffer.buffer).toBe(samples.buffer);
        expect(buffer.byteOffset).toBe(samples.byteOffset);
        expect(buffer.byteLength).toBe(samples.byteLength);
        expect(sampleRateHz).toBe(16000);
        expect(hasVoicedFrame).toBe(true);
    });

    it('keeps a shifted samples view without copying', async () => {
        mockNative.measureVoicePeriodicityDb.mockResolvedValue(null);
        const backing = new Float32Array([0.1, 0.2, 0.3, 0.4]);
        const view = backing.subarray(1, 3);

        const value = await new TiroDsp().measureVoicePeriodicityDb(view, 16000, false);

        expect(value).toBeNull();
        const [buffer, , hasVoicedFrame] = mockNative.measureVoicePeriodicityDb.mock.calls[0];
        expect(buffer.buffer).toBe(backing.buffer);
        expect(buffer.byteOffset).toBe(view.byteOffset);
        expect(buffer.byteLength).toBe(view.byteLength);
        expect(Array.from(new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4))).toEqual(
            Array.from(view),
        );
        expect(hasVoicedFrame).toBe(false);
    });

    it('packs voiced flags as one byte per frame', () => {
        mockNative.measureHighFrequencyEnergyRatioDb.mockReturnValue(-7.25);

        const value = new TiroDsp().measureHighFrequencyEnergyRatioDb(new Float32Array([0.25]), 16000, [
            true,
            false,
            true,
        ]);

        expect(value).toBe(-7.25);
        const [buffer, sampleRateHz, flags] = mockNative.measureHighFrequencyEnergyRatioDb.mock.calls[0];
        expect(buffer).toBeInstanceOf(Uint8Array);
        expect(sampleRateHz).toBe(16000);
        expect(Array.from(flags)).toEqual([1, 0, 1]);
    });

    it('forwards mel geometry and returns the native float32 buffer', async () => {
        mockNative.computeMelFilterBank.mockResolvedValue(new Uint8Array(new Float32Array([1, 2, 3, 4]).buffer));
        const pcm16 = new Uint8Array([255, 255, 0, 2]);

        const payload = await new TiroDsp().computeMelFilterBank(pcm16, 16000, 4, 10, 25);

        const [pcm16Le, sampleRateHz, numMelBins, frameShiftMs, frameLengthMs] =
            mockNative.computeMelFilterBank.mock.calls[0];
        expect(Array.from(pcm16Le)).toEqual([255, 255, 0, 2]);
        expect(sampleRateHz).toBe(16000);
        expect(numMelBins).toBe(4);
        expect(frameShiftMs).toBe(10);
        expect(frameLengthMs).toBe(25);
        expect(Array.from(new Float32Array(payload))).toEqual([1, 2, 3, 4]);
    });

    it('copies a shifted mel result view into a standalone ArrayBuffer', async () => {
        const backing = new Float32Array([99, 0.5, 0.25]);
        const shifted = new Uint8Array(backing.buffer, Float32Array.BYTES_PER_ELEMENT, 2 * Float32Array.BYTES_PER_ELEMENT);
        mockNative.computeLogMelSpectrogram.mockResolvedValue(shifted);

        const payload = await new TiroDsp().computeLogMelSpectrogram(new Uint8Array([1, 0]), 16000, 2, 10, 25, 0.97);

        const [, , , , , preemphCoeff] = mockNative.computeLogMelSpectrogram.mock.calls[0];
        expect(preemphCoeff).toBe(0.97);
        expect(payload.byteLength).toBe(2 * Float32Array.BYTES_PER_ELEMENT);
        expect(Array.from(new Float32Array(payload))).toEqual([0.5, 0.25]);
    });

    it('forwards row-major double voiceprint vectors and returns the native cluster sides', () => {
        mockNative.splitVoiceprintsInTwoVoices.mockReturnValue(new Uint8Array([0, 1, 0]));
        const vectors = new Float64Array([1, 2, 3, 4, 5, 6]);

        const sides = new TiroDsp().splitVoiceprintsInTwoVoices(vectors, 3);

        expect(Array.from(sides)).toEqual([0, 1, 0]);
        const [forwarded, dimension] = mockNative.splitVoiceprintsInTwoVoices.mock.calls[0];
        expect(forwarded).toBe(vectors);
        expect(dimension).toBe(3);
    });

    it('throws a domain exception when the native module is not registered', async () => {
        jest.mocked(requireOptionalNativeModule).mockReturnValue(undefined);

        await expect(new TiroDsp().measureVoicePeriodicityDb(new Float32Array([0.1]), 16000, true)).rejects.toThrow(
            TiroDspUnavailableException,
        );
    });
});
