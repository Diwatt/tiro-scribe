/**
 * Debt - what is left of a cooldown deadline: only its remaining part is
 * ever paid, and nothing once the time went by.
 */
export class Debt {
    private constructor(public readonly untilMs: number) {}

    public static none(): Debt {
        return new Debt(0);
    }

    public static until(untilMs: number): Debt {
        return new Debt(Math.max(0, untilMs));
    }

    public getRemainingMs(nowMs: number): number {
        return Math.max(0, this.untilMs - nowMs);
    }
}
