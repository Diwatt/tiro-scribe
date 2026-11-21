import type { ParakeetAsrModel } from '@/InferenceModel/Asr';
import type { Transcriber } from './Transcriber';

/** {@link Transcriber} over the Parakeet model; Parakeet v3 detects the language itself, so the tag is ignored. */
export class ParakeetTranscriber implements Transcriber {
    public constructor(private readonly model: ParakeetAsrModel) {}

    public async transcribe(audio: Float32Array, _languageTag: string): Promise<string> {
        const result = await this.model.run(audio);

        return result.text;
    }

    public async dispose(): Promise<void> {
        return this.model.dispose();
    }
}
