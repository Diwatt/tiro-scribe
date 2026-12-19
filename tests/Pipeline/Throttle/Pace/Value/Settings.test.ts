import { Container } from '@/Core/Container';
import { Settings } from '@/Pipeline/Throttle/Pace/Value/Settings';

describe('Settings', () => {
    it('carries the gentle setting it is created with', () => {
        expect(new Settings(false).isGentleDuringRecordingEnabled).toBe(false);
        expect(new Settings(true).isGentleDuringRecordingEnabled).toBe(true);
    });

    it('ships Gentle during a recording disabled', () => {
        expect(Container.get(Settings).isGentleDuringRecordingEnabled).toBe(false);
    });
});
