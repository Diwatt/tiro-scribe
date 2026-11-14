/**
 * AsrEngineIdentity - identity of the deployed model bundle an engine runs,
 * stamped into each persisted transcription.
 */
export class AsrEngineIdentity {
    public constructor(
        public readonly name: string,
        public readonly version: string,
    ) {}
}
