import { TiroDsp } from 'tiro-dsp';
import { HighFrequencyEnergyMeasurer } from '@/Pipeline';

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

describe('HighFrequencyEnergyMeasurer', () => {
    const measurer = (): HighFrequencyEnergyMeasurer => new HighFrequencyEnergyMeasurer(new TiroDsp());

    it('forwards the samples, the sample rate and the voiced frames to TiroDsp', () => {
        mockDsp = {
            measureVoicePeriodicityDb: jest.fn(),
            measureHighFrequencyEnergyRatioDb: jest.fn().mockReturnValue(-7.25),
        };
        const samples = new Float32Array([0.25, -0.5, 0.75]);
        const voicedFrames = [true, false, true];

        const value = measurer().getHighFrequencyEnergyRatioDbOf(samples, voicedFrames);

        expect(value).toBe(-7.25);
        const [forwardedSamples, sampleRateHz, forwardedFlags] = mockDsp.measureHighFrequencyEnergyRatioDb.mock.calls[0];
        expect(forwardedSamples).toBe(samples);
        expect(sampleRateHz).toBe(16_000);
        expect(forwardedFlags).toBe(voicedFrames);
    });

    it('propagates null and native failures', () => {
        mockDsp = {
            measureVoicePeriodicityDb: jest.fn(),
            measureHighFrequencyEnergyRatioDb: jest.fn().mockReturnValue(null),
        };
        expect(measurer().getHighFrequencyEnergyRatioDbOf(new Float32Array([0.1]), [true])).toBeNull();

        mockDsp.measureHighFrequencyEnergyRatioDb.mockImplementation(() => {
            throw new Error('native failure');
        });
        expect(() => measurer().getHighFrequencyEnergyRatioDbOf(new Float32Array([0.1]), [true])).toThrow(
            'native failure',
        );
    });
});
