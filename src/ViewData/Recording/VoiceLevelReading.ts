import { VoiceLevel } from './VoiceLevel';

/** The wording and color of one stable voice-level reading. */
export class VoiceLevelReading {
    public constructor(
        public readonly level: VoiceLevel,
        public readonly title: string,
        public readonly text: string,
        public readonly color: string,
    ) {}

    /** Only the three voice levels carry a filled active circle. */
    public hasActiveCircle(): boolean {
        return (
            this.level === VoiceLevel.Weak ||
            this.level === VoiceLevel.Ideal ||
            this.level === VoiceLevel.Strong
        );
    }

    public hasTitle(): boolean {
        return this.title !== '';
    }
}
