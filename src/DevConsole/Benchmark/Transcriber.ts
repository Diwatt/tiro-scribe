/** A loaded ASR model the benchmark can time, whatever the engine behind it. */
export interface Transcriber {
    transcribe(audio: Float32Array, languageTag: string): Promise<string>;
    dispose(): Promise<void>;
}
