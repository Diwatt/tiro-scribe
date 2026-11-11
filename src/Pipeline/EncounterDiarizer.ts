import type { DecryptedChunk } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import type { AppLogger } from '@/Core/AppLogger';
import type { SpeechTurn } from '@/Entity';
import type { Vad } from '@/InferenceModel/Model';
import type { Biocode, BiocodeFactory, SpeakerVectorExtractor } from '@/InferenceModel/Speaker';
import type { PcmSampleConverter } from '@/Math';
import type { AsrRunInput } from './AsrRunInput';
import { AsrRunInputBuilder } from './AsrRunInputBuilder';
import { AudioCutter } from './AudioCutter';
import { ClassifiedSegment } from './ClassifiedSegment';
import { EncounterDiarization } from './EncounterDiarization';
import { VadWindowFramer } from './VadWindowFramer';

/**
 * EncounterDiarizer - second pipeline pass: attributes every speechTurn of the
 * encounter recording to the therapist or the patient. The stream replays
 * through the same framing as the transcription pass (framer, VAD, cutter),
 * each stored segment is embedded with CAM++, projected with the therapist's
 * matrix and compared to the enrolled therapist biocode at the calibrated
 * match threshold; below the threshold is the patient (two-speaker encounter
 * assumption). The calibrated windowing policy lives in the
 * SpeakerVectorExtractor, the threshold comes from the 09/11 desktop
 * calibration on the Gloria fixtures.
 */
export class EncounterDiarizer {
    public static readonly MATCH_THRESHOLD = 0.4;
    public static readonly THERAPIST_LABEL = 'therapist';
    public static readonly PATIENT_LABEL = 'patient';

    public constructor(
        private readonly vad: Vad,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly biocodeFactory: BiocodeFactory,
        private readonly logger: AppLogger,
    ) {}

    /**
     * Labels the given speechTurns in place from a replay of the encrypted
     * recording. SpeechTurns pair with segments on identical stream bounds, with
     * a nearest-start fallback for rounding drift.
     */
    public async labelSpeechTurns(
        speechTurns: SpeechTurn[],
        encryptedPath: string,
        therapistBiocode: Biocode,
        projectionMatrix: number[][],
    ): Promise<EncounterDiarization> {
        const inputs = await this.replayInputs(encryptedPath);
        const classified = await this.classifySegments(inputs, therapistBiocode, projectionMatrix);

        return this.applyLabels(classified, speechTurns);
    }

    private async applyLabels(
        classified: ClassifiedSegment[],
        speechTurns: SpeechTurn[],
    ): Promise<EncounterDiarization> {
        let nbMatched = 0;
        let nbTherapistSegments = 0;
        let nbPatientSegments = 0;
        for (const { segment, speakerLabel } of classified) {
            if (speakerLabel === EncounterDiarizer.THERAPIST_LABEL) {
                nbTherapistSegments += 1;
            } else {
                nbPatientSegments += 1;
            }

            const speechTurn = EncounterDiarizer.findSpeechTurn(speechTurns, segment.startMs, segment.endMs);
            if (speechTurn !== null) {
                speechTurn.speakerLabel = speakerLabel;
                nbMatched += 1;
            }

            this.logger.debug('[EncounterDiarizer] speechTurn match', {
                startMs: segment.startMs,
                endMs: segment.endMs,
                speakerLabel,
                matchedSpeechTurn: speechTurn !== null,
            });
        }

        return EncounterDiarization.create(speechTurns.length, nbMatched, nbTherapistSegments, nbPatientSegments);
    }

    /** Embeds every stored segment and attributes it at the calibrated threshold. */
    private async classifySegments(
        inputs: AsrRunInput[],
        therapistBiocode: Biocode,
        projectionMatrix: number[][],
    ): Promise<ClassifiedSegment[]> {
        const classified: ClassifiedSegment[] = [];
        let firstSegmentBiocode: Biocode | null = null;
        for (const input of inputs) {
            for (const segment of input.getSegments()) {
                const pcm = input.getSamples().subarray(segment.offsetInInput, segment.getEndInInput());
                const speakerVector = await this.speakerVectorExtractor.extract(pcm);
                const segmentBiocode = this.biocodeFactory.create(speakerVector, projectionMatrix);
                const similarity = segmentBiocode.similarityTo(therapistBiocode);
                const segmentSelfSimilarity = firstSegmentBiocode?.similarityTo(segmentBiocode) ?? 1;
                firstSegmentBiocode ??= segmentBiocode;
                const speakerLabel = this.speakerLabelFor(similarity);
                classified.push(ClassifiedSegment.create(segment, speakerLabel, similarity, segmentSelfSimilarity));

                this.logger.debug('[EncounterDiarizer] segment', {
                    startMs: segment.startMs,
                    endMs: segment.endMs,
                    similarity: Math.round(similarity * 1000) / 1000,
                    segmentSelfSimilarity: Math.round(segmentSelfSimilarity * 1000) / 1000,
                    vectorNorm:
                        Math.round(speakerVector.vector.reduce((sum, value) => sum + value * value, 0) * 10000) / 10000,
                    speakerLabel,
                });
            }
        }

        return classified;
    }

    private async replayInputs(encryptedPath: string): Promise<AsrRunInput[]> {
        const config = this.vad.getConfig();
        this.vad.reset();
        const framer = new VadWindowFramer(config.windowSamples);
        const cutter = new AudioCutter(
            config.windowSamples,
            config.sampleRateHz,
            new AsrRunInputBuilder(config.windowSamples, config.sampleRateHz),
        );

        const inputs: AsrRunInput[] = [];
        const reader = await SecureRecorder.openDecryptedStream(encryptedPath);

        try {
            for await (const chunk of reader) {
                inputs.push(...(await this.collectInputs(chunk, framer, cutter)));
            }
        } finally {
            await reader.close();
        }

        const finalInput = cutter.endOfStream();
        if (finalInput !== null) {
            inputs.push(finalInput);
        }

        return inputs;
    }

    private speakerLabelFor(similarity: number): string {
        return similarity >= EncounterDiarizer.MATCH_THRESHOLD
            ? EncounterDiarizer.THERAPIST_LABEL
            : EncounterDiarizer.PATIENT_LABEL;
    }

    private async collectInputs(
        chunk: DecryptedChunk,
        framer: VadWindowFramer,
        cutter: AudioCutter,
    ): Promise<AsrRunInput[]> {
        const samples = this.sampleConverter.int16ToFloat32(this.sampleConverter.bytesToInt16(chunk.data));
        const collected: AsrRunInput[] = [];

        for (const window of framer.frame(samples)) {
            const speechProbability = await this.vad.run(window);
            const input = cutter.cut(window, speechProbability);
            if (input !== null) {
                collected.push(input);
            }
        }

        return collected;
    }

    private static findSpeechTurn(speechTurns: SpeechTurn[], startMs: number, endMs: number): SpeechTurn | null {
        const exact = speechTurns.find(
            (speechTurn) => speechTurn.startTime === startMs && speechTurn.endTime === endMs,
        );
        if (exact !== undefined) {
            return exact;
        }

        let nearest: SpeechTurn | null = null;
        let bestStartDistance = Number.POSITIVE_INFINITY;
        for (const speechTurn of speechTurns) {
            const startDistance = Math.abs(speechTurn.startTime - startMs);
            if (startDistance < bestStartDistance) {
                bestStartDistance = startDistance;
                nearest = speechTurn;
            }
        }

        return nearest;
    }
}
