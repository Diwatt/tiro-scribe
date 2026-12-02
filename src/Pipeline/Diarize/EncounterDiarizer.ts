import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { TimedText } from '@/InferenceModel/Asr';
import type {
    BiocodeFactory,
    SpeakerVectorExtractor,
    TherapistVoiceReference,
} from '@/InferenceModel/SpeakerRecognition';
import { Biocode } from '@/InferenceModel/SpeakerRecognition';
import type { RecordingCutter } from '../Cut/RecordingCutter';
import { PipelineTimings } from '../PipelineTimings';
import { DiarizationPolicy } from './DiarizationPolicy';
import { DiarizationResult } from './DiarizationResult';
import { PhraseVoiceprint, type VoiceprintVector } from './PhraseVoiceprint';
import { SpeakerLabeledPhrase } from './SpeakerLabeledPhrase';
import { SpeakerLabeledText } from './SpeakerLabeledText';
import { SpeakerReplay } from './SpeakerReplay';
import { SpeakerTimeline } from './SpeakerTimeline';
import { VoiceLabel } from './VoiceLabel';
import { VoiceSplit } from './VoiceSplit';

dayjs.extend(utc);

/**
 * EncounterDiarizer - second pipeline pass: attributes dated text jobs to
 * the therapist or the patient. The stream replays through its own
 * RecordingCutter with the diarization policy (short single-voice phrases,
 * AudioCutterPolicy.createForDiarization()), so voiceprints never mix voices the
 * way a full ASR segment would; every phrase is embedded with CAM++ and
 * projected with the therapist's matrix. The projected voiceprints of the long
 * phrases are split into the session's own two voices (VoiceSplit -
 * determined in-session, robust to the room, the microphone and the
 * voice: no absolute threshold), the voice clearing the enrolled therapist
 * biocode floor with a margin over the runner-up becomes "therapist" and every
 * other
 * voice groups as "patient". Only the phrases whose voiced speech cleared
 * the policy floor shape the split - a cut that landed in a pause carries a
 * diluted voiceprint that would drag a centroid. The consecutive phrase
 * speakers form a SpeakerTimeline and each dated text job takes the majority
 * speaker over its interval; a job straddling two speakers keeps its bounds
 * with a diluted confidence.
 */
export class EncounterDiarizer {
    public constructor(
        private readonly inputSource: RecordingCutter,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
        private readonly biocodeFactory: BiocodeFactory,
        private readonly logger: AppLogger,
    ) {}

    /**
     * Attributes each dated text job to the majority speaker over its
     * interval, from a replay of the encrypted recording. Every job receives
     * an attribution (zero loss) and keeps its bounds.
     */
    public async attributeSpeakers(
        timedTexts: readonly TimedText[],
        encryptedPath: string,
        voiceReference: TherapistVoiceReference,
    ): Promise<DiarizationResult<SpeakerLabeledText>> {
        const policy = DiarizationPolicy.create();
        const { timeline, voiceprints, split, voiceLabels } = await this.buildTimeline(
            encryptedPath,
            voiceReference,
            policy,
        );
        const attributed = this.getAttributedJobs(timeline, timedTexts);
        const nbTherapistTexts = attributed.filter((job) => job.speakerLabel === VoiceLabel.THERAPIST).length;
        const nbGrayBandTexts = attributed.filter((job) => job.speakerConfidence < policy.netMarginAbove).length;

        this.logger.debug('[EncounterDiarizer] jobs attributed', {
            nbJobs: attributed.length,
            nbTherapistTexts,
            nbPatientTexts: attributed.length - nbTherapistTexts,
            nbGrayBandTexts,
        });

        return new DiarizationResult(attributed, this.getPatientBiocodeOf(voiceprints, split, voiceLabels, policy));
    }

    /** The replay either measured phrase speakers and attributes every job
     * through the timeline, or carries no voice at all and every job groups
     * as patient with a zero confidence - nothing is ever dropped. */
    private getAttributedJobs(timeline: SpeakerTimeline, timedTexts: readonly TimedText[]): SpeakerLabeledText[] {
        if (timeline.phraseSpeakers.length === 0) {
            return timedTexts.map((timedText) => new SpeakerLabeledText(timedText, VoiceLabel.PATIENT, 0));
        }

        return timedTexts.map((timedText) => timeline.attribute(timedText));
    }

    /** The normalized mean of the patient phrases that cleared the net-margin
     * gate, with their mean confidence: the multi-session identity this
     * encounter's patient carries forward. Null when no phrase is both a
     * measured patient voiceprint and a clear split win. */
    private getPatientBiocodeOf(
        voiceprints: readonly PhraseVoiceprint[],
        split: VoiceSplit,
        voiceLabels: readonly string[],
        policy: DiarizationPolicy,
    ): Biocode | null {
        const vectors: VoiceprintVector[] = [];
        const confidences: number[] = [];
        for (let index = 0; index < voiceprints.length; index += 1) {
            const voiceprint = voiceprints[index];
            const assignment = split.assignments[index];
            if (voiceLabels[assignment.voiceIndex] !== VoiceLabel.PATIENT) {
                continue;
            }
            if (voiceprint.voiceprintMs < policy.minPhraseMs || !split.isConfident(index)) {
                continue;
            }
            vectors.push([...voiceprint.vector]);
            confidences.push(assignment.confidence);
        }
        if (vectors.length === 0) {
            return null;
        }
        const mean = VoiceSplit.normalizedMeanOf(vectors);
        if (mean === null) {
            return null;
        }
        const confidence = confidences.reduce((sum, value) => sum + value, 0) / confidences.length;
        this.logger.debug('[EncounterDiarizer] patient fingerprint', { nbPhrases: vectors.length, confidence });

        return new Biocode([...mean], confidence, dayjs.utc());
    }

    /** Replays the recording once, measures one CAM++ voiceprint per phrase,
     * splits the long ones into the session's own voices and labels every
     * phrase from its voice. */
    private async buildTimeline(
        encryptedPath: string,
        voiceReference: TherapistVoiceReference,
        policy: DiarizationPolicy,
    ): Promise<SpeakerReplay> {
        const voiceprints = await this.measureVoiceprints(encryptedPath, voiceReference);
        const split = VoiceSplit.determine(voiceprints, policy);
        const voiceLabels = this.labelVoices(split, voiceReference, policy);

        const phraseSpeakers = voiceprints.map((voiceprint, index) => {
            const assignment = split.assignments[index];
            const speakerLabel = voiceLabels[assignment.voiceIndex] ?? VoiceLabel.PATIENT;
            this.logPhrase(voiceprint, assignment.similarity, speakerLabel);

            return new SpeakerLabeledPhrase(
                voiceprint.startMs,
                voiceprint.endMs,
                speakerLabel,
                assignment.similarity,
                assignment.confidence,
                voiceprint.voiceprintMs,
            );
        });

        this.logger.debug('[EncounterDiarizer] timeline built', {
            nbPhrases: phraseSpeakers.length,
            nbVoices: split.centroids.length,
            isSingleVoice: split.isSingleVoice,
        });

        return new SpeakerReplay(SpeakerTimeline.create(phraseSpeakers, policy), voiceprints, split, voiceLabels);
    }

    /** One CAM++ embedding per phrase of the replay. */
    private async measureVoiceprints(
        encryptedPath: string,
        voiceReference: TherapistVoiceReference,
    ): Promise<PhraseVoiceprint[]> {
        const voiceprints: PhraseVoiceprint[] = [];
        let embeddingMs = 0;

        for await (const asrInput of this.inputSource.cutAll(encryptedPath, new PipelineTimings())) {
            for (const segment of asrInput.getSegments()) {
                const embeddingStartedAt = Date.now();
                const speakerVector = await this.speakerVectorExtractor.extract(
                    asrInput.getSamples().subarray(segment.offsetInInput, segment.getEndInInput()),
                );
                embeddingMs += Date.now() - embeddingStartedAt;

                const phraseBiocode = this.biocodeFactory.create(speakerVector, voiceReference.projectionMatrix);
                const voiceprintMs = (segment.nbSamples / asrInput.getSampleRateHz()) * 1000;
                voiceprints.push(
                    new PhraseVoiceprint(
                        segment.startMs,
                        segment.endMs,
                        voiceprintMs,
                        asrInput.voicedMs,
                        phraseBiocode.projectedVector,
                    ),
                );
            }
        }

        this.logger.debug('[EncounterDiarizer] voiceprints measured', {
            nbVoiceprints: voiceprints.length,
            embeddingMs,
        });

        return voiceprints;
    }

    /** Names the voices: the one clearing the naming floor with a margin
     * over the runner-up becomes "therapist", every other voice - and all
     * voices when none clears the floor or when the margin cannot separate
     * them (doubt never names a therapist) - groups as "patient". */
    private labelVoices(
        split: VoiceSplit,
        voiceReference: TherapistVoiceReference,
        policy: DiarizationPolicy,
    ): string[] {
        const similarities = split.centroids.map((centroid) => this.getSimilarityToTherapist(centroid, voiceReference));
        const therapistVoiceIndex = EncounterDiarizer.therapistVoiceOf(similarities, policy);

        return split.centroids.map((_, nbVoice) =>
            nbVoice === therapistVoiceIndex ? VoiceLabel.THERAPIST : VoiceLabel.PATIENT,
        );
    }

    private getSimilarityToTherapist(centroid: VoiceprintVector, voiceReference: TherapistVoiceReference): number {
        // the centroid already lives in the projected space: the comparison is
        // a plain cosine against the enrolled biocode, never a re-projection
        const centroidBiocode = new Biocode([...centroid], 1, dayjs.utc());

        return centroidBiocode.getSimilarityTo(voiceReference.biocode);
    }

    private logPhrase(voiceprint: PhraseVoiceprint, similarity: number, speakerLabel: string): void {
        this.logger.debug('[EncounterDiarizer] phrase', {
            startMs: voiceprint.startMs,
            endMs: voiceprint.endMs,
            similarity: EncounterDiarizer.roundThousandths(similarity),
            vectorNorm: EncounterDiarizer.roundTenThousandths(EncounterDiarizer.getSquaredSum(voiceprint.vector)),
            speakerLabel,
        });
    }

    private static roundTenThousandths(value: number): number {
        return Math.round(value * 10000) / 10000;
    }

    private static roundThousandths(value: number): number {
        return Math.round(value * 1000) / 1000;
    }

    private static getSquaredSum(vector: readonly number[]): number {
        let sum = 0;
        for (const value of vector) {
            sum += value * value;
        }

        return sum;
    }

    /** The voice clearing the naming floor with a margin over the runner-up;
     * a lone voice answers to the floor alone. */
    private static therapistVoiceOf(similarities: readonly number[], policy: DiarizationPolicy): number | null {
        const ranked = [...similarities].sort((left, right) => right - left);
        if ((ranked[0] as number) <= policy.therapistNamingFloor) {
            return null;
        }
        const runnerUp = ranked[1];
        if (runnerUp !== undefined && (ranked[0] as number) - runnerUp < policy.therapistNamingMargin) {
            return null;
        }

        return similarities.indexOf(ranked[0] as number);
    }
}
