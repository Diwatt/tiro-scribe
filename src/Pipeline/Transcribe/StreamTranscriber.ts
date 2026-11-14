import type { AppLogger } from '@/Core/AppLogger';
import type { SpeechTurn } from '@/Entity';
import type { AsrRunMetric } from '@/InferenceModel/Model';
import { Asr } from '@/InferenceModel/Model';
import type { AsrInputSource } from '../AsrInputSource';
import type { AsrRunInput } from '../Cut/AsrRunInput';
import { PipelineTimings } from '../PipelineTimings';
import { StreamTranscription } from './StreamTranscription';

/**
 * StreamTranscriber - transcribes an encrypted recording by consuming the
 * AsrInputSource pull path: every AsrRunInput goes through one ASR run and
 * produces one unattributed SpeechTurn per input segment (the temporary
 * Parakeet adapter groups tokens into one dated text unit per phrase; the
 * speaker attribution belongs to the diarization pass). One instance can
 * transcribe several streams one after the other.
 */
export class StreamTranscriber {
    public static readonly GREEDY_CONFIDENCE = 1;

    public constructor(
        private readonly inputSource: AsrInputSource,
        private readonly asr: Asr,
        private readonly logger: AppLogger,
    ) {}

    public async transcribe(encryptedPath: string): Promise<StreamTranscription> {
        const timings = new PipelineTimings();
        const speechTurns: SpeechTurn[] = [];

        for await (const asrInput of this.inputSource.pull(encryptedPath, timings)) {
            speechTurns.push(...(await this.transcribeAsrInput(asrInput, timings)));
        }

        this.logger.debug('[StreamTranscriber] done', {
            nbSpeechTurns: speechTurns.length,
            decryptMs: timings.getDecryptMs(),
            convertMs: timings.getConvertMs(),
            vadMs: timings.getVadMs(),
            cutMs: timings.getCutMs(),
            asrMs: timings.getAsrMs(),
        });

        return StreamTranscription.create(speechTurns, timings, Asr.MODEL_NAME, Asr.MODEL_VERSION);
    }

    private async transcribeAsrInput(asrInput: AsrRunInput, timings: PipelineTimings): Promise<SpeechTurn[]> {
        const metric = await this.runAsr(asrInput, timings);

        const segmentTexts = asrInput
            .bucketTokenIdsPerSegment(metric.tokenIds, metric.frameIndexes, Asr.ENCODER_FRAME_MS)
            .map((tokenIds) => this.asr.decodeTokenIds(tokenIds));

        return asrInput.toSpeechTurns(segmentTexts, StreamTranscriber.GREEDY_CONFIDENCE, metric.languageTag);
    }

    /** Runs one ASR pass over the input's samples and accounts its wall time. */
    private async runAsr(asrInput: AsrRunInput, timings: PipelineTimings): Promise<AsrRunMetric> {
        const asrStartedAt = Date.now();
        const metric = await this.asr.run(asrInput.getSamples());
        timings.addAsr(Date.now() - asrStartedAt);

        return metric;
    }
}
