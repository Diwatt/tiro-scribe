/** When a counted event falls in the encounter: positions from 0 (start) to 1 (end),
 * the first moment the transcript opens on and one sentence. */
export class MomentTimelineView {
    public constructor(
        public readonly positions: readonly number[],
        public readonly sentence: string,
        public readonly firstStartMs: number,
    ) {}
}
