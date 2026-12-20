import { TiroDsp } from 'tiro-dsp';
import { VoicePeriodicityMeasurer } from '@/Pipeline';

let mockDsp: { measureVoicePeriodicityDb: jest.Mock; measureHighFrequencyEnergyRatioDb: jest.Mock };

jest.mock('tiro-dsp', () => ({
    TiroDsp: class {
        public measureVoicePeriodicityDb(...args: unknown[]): Promise<number | null> {
            return mockDsp.measureVoicePeriodicityDb(...args);
        }

        public measureHighFrequencyEnergyRatioDb(...args: unknown[]): number | null {
            return mockDsp.measureHighFrequencyEnergyRatioDb(...args);
        }
    },
}));

describe('VoicePeriodicityMeasurer', () => {
    const measurer = (): VoicePeriodicityMeasurer => new VoicePeriodicityMeasurer(new TiroDsp());

    it('forwards the samples, the sample rate and the voiced flag to TiroDsp', async () => {
        mockDsp = {
            measureVoicePeriodicityDb: jest.fn().mockResolvedValue(12.5),
            measureHighFrequencyEnergyRatioDb: jest.fn(),
        };
        const samples = new Float32Array([0.25, -0.5, 0.75]);

        const value = await measurer().getVoicePeriodicityDbOf(samples, [true, false]);

        expect(value).toBe(12.5);
        const [forwardedSamples, sampleRateHz, hasVoicedFrame] = mockDsp.measureVoicePeriodicityDb.mock.calls[0];
        expect(forwardedSamples).toBe(samples);
        expect(sampleRateHz).toBe(16_000);
        expect(hasVoicedFrame).toBe(true);
    });

    it('reports no voiced frame when every flag is false', async () => {
        mockDsp = {
            measureVoicePeriodicityDb: jest.fn().mockResolvedValue(null),
            measureHighFrequencyEnergyRatioDb: jest.fn(),
        };

        const value = await measurer().getVoicePeriodicityDbOf(new Float32Array([0.1]), [false, false]);

        expect(value).toBeNull();
        expect(mockDsp.measureVoicePeriodicityDb.mock.calls[0][2]).toBe(false);
    });

    it('propagates TiroDsp rejections', async () => {
        mockDsp = {
            measureVoicePeriodicityDb: jest.fn().mockRejectedValue(new Error('native failure')),
            measureHighFrequencyEnergyRatioDb: jest.fn(),
        };

        await expect(measurer().getVoicePeriodicityDbOf(new Float32Array([0.1]), [true])).rejects.toThrow(
            'native failure',
        );
    });
});
