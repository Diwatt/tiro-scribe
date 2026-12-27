import { VoiceHistoryBand } from '@/Pipeline/Prosody/Habit/Value/VoiceHistoryBand';

describe('VoiceHistoryBand', () => {
    const band = new VoiceHistoryBand(150, 170);

    it('accepts values inside the inclusive bounds', () => {
        expect(band.isOutOfRange(150)).toBe(false);
        expect(band.isOutOfRange(160)).toBe(false);
        expect(band.isOutOfRange(170)).toBe(false);
    });

    it('flags values below the lower bound and above the upper bound', () => {
        expect(band.isOutOfRange(149.9)).toBe(true);
        expect(band.isOutOfRange(170.1)).toBe(true);
    });
});
