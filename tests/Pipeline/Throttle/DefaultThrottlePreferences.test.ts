import { DefaultThrottlePreferences } from '@/Pipeline/Throttle/DefaultThrottlePreferences';

describe('DefaultThrottlePreferences', () => {
    it('ships Gentle during a recording disabled', () => {
        const preferences = new DefaultThrottlePreferences();

        expect(preferences.isGentleDuringRecordingEnabled()).toBe(false);
    });
});
