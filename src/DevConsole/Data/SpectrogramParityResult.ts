export enum SpectrogramParityVerdict {
    Passed = 'passed',
    Failed = 'failed',
}

/** Native vs JS log-mel comparison over the frames both spectrograms share. */
export class SpectrogramParityResult {
    public constructor(
        public readonly nbJsFrames: number,
        public readonly nbNativeFrames: number,
        public readonly nbComparedFrames: number,
        public readonly maxAbsoluteDifference: number,
        public readonly cosineSimilarity: number,
        public readonly nativeComputeMs: number,
        public readonly verdict: SpectrogramParityVerdict,
    ) {}
}
