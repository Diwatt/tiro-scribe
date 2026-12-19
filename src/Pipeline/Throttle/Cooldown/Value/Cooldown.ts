/**
 * Cooldown - the rest owed after one finished job: the effective cooldown
 * factor that produced it and the capped duration in milliseconds.
 */
export class Cooldown {
    public constructor(
        public readonly factor: number,
        public readonly durationMs: number,
    ) {}
}
