/** RMS frame levels of one chunk on the 25 ms / 10 ms grid, anchored at its start on the encounter timeline. */
export class EncounterChunkLevels {
    public constructor(
        public readonly chunkStartMs: number,
        public readonly levelsDbfs: readonly number[],
    ) {}
}
