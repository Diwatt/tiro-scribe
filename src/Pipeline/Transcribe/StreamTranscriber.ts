import type { AppLogger } from '@/Core/AppLogger';
import { SpeechTurn } from '@/Entity';
import type { AsrEngine, AsrTranscription } from '@/InferenceModel/Asr';
import { AsrTranscribeOptions } from '@/InferenceModel/Asr';
import { v4 as uuidv4 } from 'uuid';
import type { AsrInputSource } from '../AsrInputSource';
import type { AsrRunInput } from '../Cut/AsrRunInput';
import { PipelinePhase, PipelineTimings } from '../PipelineTimings';
import { StreamTranscription } from './StreamTranscription';

/**
 * StreamTranscriber - transcribes an encrypted recording by consuming the
 * AsrInputSource pull path: every AsrRunInput is handed to the AsrEngine as
 * one transcribe call and each dated SpeechSegment becomes one unattributed
 * SpeechTurn on the absolute stream clock (the speaker attribution belongs to
 * the diarization pass). The encounter's language is imposed on every engine
 * call. One instance can transcribe several streams one after the other.
 */
export class StreamTranscriber {
    public constructor(
        private readonly inputSource: AsrInputSource,
        private readonly engine: AsrEngine,
        private readonly logger: AppLogger,
    ) {}

    public async transcribe(encryptedPath: string, language: string): Promise<StreamTranscription> {
        const timings = new PipelineTimings();
        const speechTurns: SpeechTurn[] = [];

        for await (const asrInput of this.inputSource.pull(encryptedPath, timings)) {
            speechTurns.push(...(await this.transcribeAsrInput(asrInput, timings, language)));
        }

        this.logger.debug('[StreamTranscriber] done', {
            nbSpeechTurns: speechTurns.length,
            decryptMs: timings.getMs(PipelinePhase.Decrypt),
            convertMs: timings.getMs(PipelinePhase.Convert),
            vadMs: timings.getMs(PipelinePhase.Vad),
            cutMs: timings.getMs(PipelinePhase.Cut),
            asrMs: timings.getMs(PipelinePhase.Asr),
        });

        const identity = this.engine.getProfile().identity;

        return new StreamTranscription(speechTurns, timings, identity.name, identity.version);
    }

    private speechTurnsFor(asrInput: AsrRunInput, transcription: AsrTranscription): SpeechTurn[] {
        return transcription.segments.map(
            (segment) =>
                new SpeechTurn(
                    uuidv4(),
                    asrInput.startMs + segment.startMs,
                    asrInput.startMs + segment.endMs,
                    segment.text,
                    SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
                    segment.confidence,
                    transcription.languageTag,
                ),
        );
    }

    /** Runs one engine transcribe over the input's samples and accounts its wall time. */
    private async transcribeAsrInput(asrInput: AsrRunInput, timings: PipelineTimings, language: string): Promise<SpeechTurn[]> {
        const options = new AsrTranscribeOptions(language);
        const asrStartedAt = Date.now();
        const transcription = await this.engine.transcribe(asrInput.getSamples(), options);
        timings.add(PipelinePhase.Asr, Date.now() - asrStartedAt);

        return this.speechTurnsFor(asrInput, transcription);
    }
}
