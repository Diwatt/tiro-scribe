import type { DecryptedChunk } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import { v4 as uuidv4 } from 'uuid';
import type { AppLogger } from '@/Core/AppLogger';
import { SpeechTurn } from '@/Entity';
import type { Vad } from '@/InferenceModel/Model';
import { Asr } from '@/InferenceModel/Model';
import type { PcmSampleConverter } from '@/Math';
import type { AsrRunInput } from './AsrRunInput';
import { AsrRunInputBuilder } from './AsrRunInputBuilder';
import { AudioCutter } from './AudioCutter';
import { PipelineTimings } from './PipelineTimings';
import { StreamTranscription } from './StreamTranscription';
import { VadWindowFramer } from './VadWindowFramer';

/**
 * StreamTranscriber - runs the pull pipeline on an encrypted recording:
 * decrypted chunks are framed into VAD windows, the AudioCutter cuts voice
 * segments and the AsrRunInputBuilder builds ASR run inputs, one ASR run per
 * input; the tokens are then re-attributed to their original segments so
 * every speechTurn keeps its absolute stream-time boundaries. One instance can
 * transcribe several streams one after the other; the partial window left at
 * the end of the stream is never inferred.
 */
export class StreamTranscriber {
    public static readonly GREEDY_CONFIDENCE = 1;

    private readonly asr: Asr;
    private readonly logger: AppLogger;
    private readonly sampleConverter: PcmSampleConverter;
    private readonly vad: Vad;

    public constructor(vad: Vad, asr: Asr, sampleConverter: PcmSampleConverter, logger: AppLogger) {
        this.vad = vad;
        this.asr = asr;
        this.sampleConverter = sampleConverter;
        this.logger = logger;
    }

    public async transcribe(encryptedPath: string): Promise<StreamTranscription> {
        const config = this.vad.getConfig();
        const framer = new VadWindowFramer(config.windowSamples);
        const builder = new AsrRunInputBuilder(config.windowSamples, config.sampleRateHz);
        const cutter = new AudioCutter(config.windowSamples, config.sampleRateHz, builder);
        this.vad.reset();

        const timings = new PipelineTimings();
        const speakerLabel = StreamTranscriber.createSpeakerLabel();
        const speechTurns = await this.pullSpeechTurns(encryptedPath, framer, cutter, speakerLabel, timings);

        framer.takeLeftover();
        const finalInput = cutter.endOfStream();
        if (finalInput !== null) {
            speechTurns.push(...(await this.transcribeRunInput(finalInput, speakerLabel, timings)));
        }

        this.logger.debug('[StreamTranscriber] done', {
            nbSpeechTurns: speechTurns.length,
            speakerLabel,
            decryptMs: timings.getDecryptMs(),
            convertMs: timings.getConvertMs(),
            vadMs: timings.getVadMs(),
            cutMs: timings.getCutMs(),
            asrMs: timings.getAsrMs(),
        });

        return StreamTranscription.create(speechTurns, timings);
    }

    private static createSpeakerLabel(): string {
        return `spk_${Math.random().toString(36).slice(2, 6)}`;
    }

    private async pullSpeechTurns(
        encryptedPath: string,
        framer: VadWindowFramer,
        cutter: AudioCutter,
        speakerLabel: string,
        timings: PipelineTimings,
    ): Promise<SpeechTurn[]> {
        const reader = await SecureRecorder.openDecryptedStream(encryptedPath);
        const speechTurns: SpeechTurn[] = [];
        const pullStartedAt = Date.now();

        try {
            for await (const chunk of reader) {
                speechTurns.push(...(await this.transcribeChunk(chunk, framer, cutter, speakerLabel, timings)));
            }
        } finally {
            await reader.close();
        }

        timings.addDecrypt(Date.now() - pullStartedAt - timings.getPhasesMs());

        return speechTurns;
    }

    private async transcribeChunk(
        chunk: DecryptedChunk,
        framer: VadWindowFramer,
        cutter: AudioCutter,
        speakerLabel: string,
        timings: PipelineTimings,
    ): Promise<SpeechTurn[]> {
        const convertStartedAt = Date.now();
        const samples = this.sampleConverter.int16ToFloat32(this.sampleConverter.bytesToInt16(chunk.data));
        timings.addConvert(Date.now() - convertStartedAt);

        const speechTurns: SpeechTurn[] = [];

        for (const window of framer.frame(samples)) {
            const vadStartedAt = Date.now();
            const speechProbability = await this.vad.run(window);
            timings.addVad(Date.now() - vadStartedAt);

            const cutStartedAt = Date.now();
            const input = cutter.cut(window, speechProbability);
            timings.addCut(Date.now() - cutStartedAt);

            if (input !== null) {
                speechTurns.push(...(await this.transcribeRunInput(input, speakerLabel, timings)));
            }
        }

        return speechTurns;
    }

    private async transcribeRunInput(
        input: AsrRunInput,
        speakerLabel: string,
        timings: PipelineTimings,
    ): Promise<SpeechTurn[]> {
        const asrStartedAt = Date.now();
        const metric = await this.asr.run(input.getSamples());
        timings.addAsr(Date.now() - asrStartedAt);

        const segmentBuckets = input.getSegments().map((): number[] => []);
        metric.tokenIds.forEach((tokenId, tokenIndex) => {
            const frameIndex = metric.frameIndexes[tokenIndex] * Asr.ENCODER_FRAME_MS;
            segmentBuckets[input.segmentIndexAt(input.absoluteMsAt(frameIndex))].push(tokenId);
        });

        return input
            .getSegments()
            .map(
                (segment, segmentIndex) =>
                    new SpeechTurn(
                        uuidv4(),
                        segment.startMs,
                        segment.endMs,
                        this.asr.decodeTokenIds(segmentBuckets[segmentIndex]),
                        speakerLabel,
                        StreamTranscriber.GREEDY_CONFIDENCE,
                        metric.languageTag,
                    ),
            );
    }
}
