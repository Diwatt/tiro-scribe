/** One Silero decision on a 32 ms analysis frame: its range on the encounter timeline and speech probability. */
export class VoiceActivityFrame {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly probability: number,
    ) {}
}
