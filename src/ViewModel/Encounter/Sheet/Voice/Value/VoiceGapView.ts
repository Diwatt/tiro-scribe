import type { VoiceGapLevel } from './VoiceGapLevel';

/** How far a change stands from the habit, on the three-step scale and in its word. */
export class VoiceGapView {
    public constructor(
        public readonly level: VoiceGapLevel,
        public readonly name: string,
    ) {}
}
