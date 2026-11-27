import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { TimedText } from '@/InferenceModel/Asr';
import type {
    BiocodeFactory,
    SpeakerVector,
    SpeakerVectorExtractor,
    TherapistVoiceReference,
} from '@/InferenceModel/SpeakerRecognition';
import { Biocode } from '@/InferenceModel/SpeakerRecognition';
import type { RecordingCutter } from '../Cut/RecordingCutter';
import { PipelineTimings } from '../PipelineTimings';
import { DiarizationResult } from './DiarizationResult';
import { SpeakerLabeledPhrase } from './SpeakerLabeledPhrase';
import { SpeakerLabeledText } from './SpeakerLabeledText';
import { SpeakerTimeline } from './SpeakerTimeline';

dayjs.extend(utc);

/**
 * EncounterDiarizer - second pipeline pass: attributes dated text units to
 * the therapist or the patient. The stream replays through its own
 * RecordingCutter with the diarization policy (short single-voice phrases,
 * AudioCutterPolicy.createForDiarization()), so voiceprints never mix voices the
 * way a full ASR segment would; every phrase is embedded with CAM++, projected
 * with the therapist's matrix and compared to the enrolled therapist biocode
 * at the calibrated match threshold — below the threshold is the patient
 * (two-speaker encounter assumption: every non-therapist voice groups as
 * "patient"). The consecutive phrase speakers form a SpeakerTimeline and each
 * dated text unit takes the majority speaker over its interval; a unit
 * straddling two speakers keeps its bounds with a diluted confidence.
 */
export class EncounterDiarizer {
    public static readonly MATCH_THRESHOLD = 0.4;
    public static readonly THERAPIST = 'therapist';
    public static readonly PATIENT = 'patient';

    public constructor(
        private readonly inputSource: RecordingCutter,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
        private readonly biocodeFactory: BiocodeFactory,
        private readonly logger: AppLogger,
    ) {}

    /**
     * Attributes each dated text unit to the majority speaker over its
     * interval, from a replay of the encrypted recording. Every unit receives
     * an attribution (zero loss) and keeps its bounds.
     */
    public async attributeSpeakers(
        timedTexts: readonly TimedText[],
        encryptedPath: string,
        voiceReference: TherapistVoiceReference,
    ): Promise<DiarizationResult<SpeakerLabeledText>> {
        const { timeline, patientVectors } = await this.buildTimeline(encryptedPath, voiceReference);
        const attributed = timeline.getPhraseSpeakers().length
            ? timedTexts.map((timedText) => timeline.attribute(timedText))
            : timedTexts.map((timedText) => new SpeakerLabeledText(timedText, EncounterDiarizer.PATIENT, 0));
        const nbTherapistTexts = attributed.filter((unit) => unit.speakerLabel === EncounterDiarizer.THERAPIST).length;
        const nbDilutedTexts = attributed.filter(
            (unit) => unit.speakerConfidence < SpeakerTimeline.MEASURED_CONFIDENCE,
        ).length;

        this.logger.debug('[EncounterDiarizer] units attributed', {
            nbUnits: attributed.length,
            nbTherapistTexts,
            nbPatientTexts: attributed.length - nbTherapistTexts,
            nbDilutedTexts,
            nbPatientPhrases: patientVectors.length,
        });

        return new DiarizationResult(attributed, this.patientBiocodeOf(patientVectors));
    }

    /** The mean projected vector of the measured patient phrases: the multi-
     * session identity this encounter's patient carries forward. Null when no
     * phrase reached the reliable voiceprint duration. */
    private patientBiocodeOf(patientVectors: readonly number[][]): Biocode | null {
        if (patientVectors.length === 0) {
            return null;
        }
        const nbDimensions = patientVectors[0].length;
        const mean = new Array<number>(nbDimensions).fill(0);
        for (const vector of patientVectors) {
            for (let dimension = 0; dimension < nbDimensions; dimension += 1) {
                mean[dimension] += vector[dimension];
            }
        }

        return new Biocode(
            mean.map((sum) => sum / patientVectors.length),
            SpeakerTimeline.MEASURED_CONFIDENCE,
            dayjs.utc(),
        );
    }

    /** Replays the recording once and measures one CAM++ voiceprint per phrase.
     * The projected vectors of the patient phrases long enough for a reliable
     * voiceprint are collected alongside: they aggregate into the patient
     * biocode the multi-session matching compares across encounters. */
    private async buildTimeline(
        encryptedPath: string,
        voiceReference: TherapistVoiceReference,
    ): Promise<{ timeline: SpeakerTimeline; patientVectors: number[][] }> {
        const phraseSpeakers: SpeakerLabeledPhrase[] = [];
        const patientVectors: number[][] = [];
        let embeddingMs = 0;

        for await (const asrInput of this.inputSource.cutAll(encryptedPath, new PipelineTimings())) {
            for (const segment of asrInput.getSegments()) {
                const embeddingStartedAt = Date.now();
                const speakerVector = await this.speakerVectorExtractor.extract(
                    asrInput.getSamples().subarray(segment.offsetInInput, segment.getEndInInput()),
                );
                embeddingMs += Date.now() - embeddingStartedAt;

                const phraseBiocode = this.biocodeFactory.create(speakerVector, voiceReference.projectionMatrix);
                const similarity = phraseBiocode.getSimilarityTo(voiceReference.biocode);
                const speakerLabel = this.speakerLabelFor(similarity);
                const voiceprintMs = (segment.nbSamples / asrInput.getSampleRateHz()) * 1000;
                phraseSpeakers.push(
                    new SpeakerLabeledPhrase(
                        segment.startMs,
                        segment.endMs,
                        speakerLabel,
                        similarity,
                        SpeakerTimeline.MEASURED_CONFIDENCE,
                        voiceprintMs,
                    ),
                );
                if (speakerLabel === EncounterDiarizer.PATIENT && voiceprintMs >= SpeakerTimeline.MIN_VOICEPRINT_MS) {
                    patientVectors.push(phraseBiocode.projectedVector);
                }
                this.logPhrase(segment.startMs, segment.endMs, similarity, speakerVector, speakerLabel);
            }
        }

        const timeline = SpeakerTimeline.create(phraseSpeakers);
        this.logger.debug('[EncounterDiarizer] timeline built', {
            nbPhrases: phraseSpeakers.length,
            nbCamCalls: phraseSpeakers.length,
            embeddingMs,
        });

        return { timeline, patientVectors };
    }

    private logPhrase(
        startMs: number,
        endMs: number,
        similarity: number,
        speakerVector: SpeakerVector,
        speakerLabel: string,
    ): void {
        this.logger.debug('[EncounterDiarizer] phrase', {
            startMs,
            endMs,
            similarity: EncounterDiarizer.roundThousandths(similarity),
            vectorNorm: EncounterDiarizer.roundTenThousandths(EncounterDiarizer.getSquaredSum(speakerVector.vector)),
            speakerLabel,
        });
    }

    private static roundTenThousandths(value: number): number {
        return Math.round(value * 10000) / 10000;
    }

    private static roundThousandths(value: number): number {
        return Math.round(value * 1000) / 1000;
    }

    private speakerLabelFor(similarity: number): string {
        return similarity >= EncounterDiarizer.MATCH_THRESHOLD
            ? EncounterDiarizer.THERAPIST
            : EncounterDiarizer.PATIENT;
    }

    private static getSquaredSum(vector: number[]): number {
        let sum = 0;
        for (const value of vector) {
            sum += value * value;
        }

        return sum;
    }
}
