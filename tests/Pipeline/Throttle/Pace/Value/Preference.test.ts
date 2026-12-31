import { Container } from '@/Core/Container';
import { Preference } from '@/Pipeline/Throttle/Pace/Value/Preference';

describe('Preference', () => {
    it('carries the gentle setting it is created with', () => {
        expect(new Preference(false).isGentleDuringRecordingEnabled).toBe(false);
        expect(new Preference(true).isGentleDuringRecordingEnabled).toBe(true);
    });

    it('ships Gentle during a recording disabled', () => {
        expect(Container.get(Preference).isGentleDuringRecordingEnabled).toBe(false);
    });
});
