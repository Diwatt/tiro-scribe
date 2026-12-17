/** The speaking-time facts of one speaker over one encounter: how long they
 * held the floor and in how many turns. */
export class SpeakerTalk {
    public static readonly MS_PER_MINUTE = 60_000;

    public constructor(
        public readonly nbTurns: number,
        public readonly spokenMs: number,
    ) {}

    public getSpokenMinutes(): number {
        return Math.floor(this.spokenMs / SpeakerTalk.MS_PER_MINUTE);
    }
}
