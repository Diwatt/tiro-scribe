import { Container } from '@/Core/Container';
import type { ThrottlePreferences } from './ThrottlePreferences';

/**
 * DefaultThrottlePreferences - the ThrottlePreferences implementation until the
 * user-facing setting exists: Gentle during a recording ships disabled, and
 * only the measured device criterion (a real ten-minute recording with zero
 * missing samples) can flip it on. The settings UI wires its own
 * ThrottlePreferences over this decision.
 */
export class DefaultThrottlePreferences implements ThrottlePreferences {
    public isGentleDuringRecordingEnabled(): boolean {
        return false;
    }
}

Container.register(DefaultThrottlePreferences, () => new DefaultThrottlePreferences());
