import { Container } from '@/Core/Container';
import { PaceSettings } from '@/Pipeline/ComputeBudget/Data/PaceSettings';

describe('PaceSettings', () => {
    it('carries the gentle setting it is created with', () => {
        expect(new PaceSettings(false).isGentleDuringRecordingEnabled).toBe(false);
        expect(new PaceSettings(true).isGentleDuringRecordingEnabled).toBe(true);
    });

    it('ships Gentle during a recording disabled', () => {
        expect(Container.get(PaceSettings).isGentleDuringRecordingEnabled).toBe(false);
    });
});
