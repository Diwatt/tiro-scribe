/** The badge an encounter row carries: the analysis still running, or how many
 * measures left the patient's habit. */
export class PreviewBadge {
    public static readonly NONE = new PreviewBadge(false, 0);

    public constructor(
        public readonly isAnalysisInProgress = false,
        public readonly nbOutOfHabit = 0,
    ) {}
}
