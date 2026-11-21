/**
 * AsrEngineIdentity - identity of the deployed model bundle an engine runs,
 * stamped into each persisted transcription.
 */
export class AsrEngineIdentity {
    public constructor(
        public readonly name: string,
        public readonly version: string,
    ) {}

    /** The single-string invalidation key of the bundle: name@version. */
    public getNameAndVersion(): string {
        return `${this.name}@${this.version}`;
    }
}
