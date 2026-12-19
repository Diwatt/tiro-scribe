import { Container } from '@/Core/Container';

/**
 * Settings - the user-facing settings the pace policy reads, shipped as a
 * value: Gentle during a recording is disabled until the activation criterion
 * is validated on the target device (a real ten-minute recording under a
 * Gentle treatment with zero missing samples). The settings UI builds its own
 * Settings over this decision.
 */
export class Settings {
    public constructor(public readonly isGentleDuringRecordingEnabled: boolean) {}
}

Container.register(Settings, () => new Settings(false));
