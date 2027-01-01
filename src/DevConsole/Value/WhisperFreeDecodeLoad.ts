/** The Whisper programs one free-decode run loaded: engine identity, file names, imposed language and load cost. */
export class WhisperFreeDecodeLoad {
    public constructor(
        public readonly engineName: string,
        public readonly engineVersion: string,
        public readonly encoderFileName: string,
        public readonly stateFileName: string,
        public readonly languageTag: string,
        public readonly loadMs: number,
    ) {}
}
