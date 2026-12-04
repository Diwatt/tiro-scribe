import type { AppLogger } from '@/Core/AppLogger';
import type { TimedText } from '@/InferenceModel/Asr';
import type { SpeakerVectorExtractor, TherapistVoiceReference } from '@/InferenceModel/SpeakerRecognition';
import { Biocode } from '@/InferenceModel/SpeakerRecognition';
import { type ProjectionMatrix, VectorMath } from '@/Math';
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

/** One phrase voting for the patient fingerprint: its voiceprint and the
 * confidence the split gave it. */
interface PatientPhrase {
    vector: VoiceprintVector;
    confidence: number;
}

/**
 * EncounterDiarizer - second pipeline pass: attributes dated text jobs to
 * the therapist or the patient. The stream replays through its own
 * RecordingCutter with the diarization policy (short single-voice phrases,
 * AudioCutterPolicy.createForDiarization()), so voiceprints never mix voices
 * the way a full ASR segment would. Every phrase carries the raw unit-length
 * CAM++ embedding; VoiceSplit cuts the session's own two voices out of the
 * phrase voiceprints, and the voice clearing the enrolled therapist biocode
 * floor with a margin over the runner-up becomes "therapist" - every other
 * voice groups as "patient". Each dated text job takes the majority speaker
 * of its interval and keeps its bounds; a job straddling two speakers keeps
 * a diluted confidence. The patient centroid leaves the session only once
 * transformed: rotated by the therapist's master-key projection into the
 * persistable biocode.
 */
export class EncounterDiarizer {
    public constructor(
        private readonly inputSource: RecordingCutter,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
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
        const replay = await this.buildTimeline(encryptedPath, voiceReference, policy);
        const attributed = this.getAttributedJobs(replay.timeline, timedTexts);
        const nbTherapistTexts = attributed.filter((job) => job.speakerLabel === VoiceLabel.THERAPIST).length;
        const nbGrayBandTexts = attributed.filter((job) => job.speakerConfidence < policy.netMarginAbove).length;

        this.logger.debug('[EncounterDiarizer] jobs attributed', {
            nbJobs: attributed.length,
            nbTherapistTexts,
            nbPatientTexts: attributed.length - nbTherapistTexts,
            nbGrayBandTexts,
        });

        return new DiarizationResult(
            attributed,
            this.getPatientBiocodeOf(replay, policy, voiceReference.patientRotation),
        );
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

    /** The persistable patient biocode: the centroid of the phrases that
     * voted patient, rotated by the master-key projection, with their mean
     * confidence. Null when no phrase both measured a patient voice and
     * cleared the gates. */
    private getPatientBiocodeOf(
        replay: SpeakerReplay,
        policy: DiarizationPolicy,
        patientRotation: ProjectionMatrix,
    ): Biocode | null {
        const patientPhrases = this.getPatientPhrasesOf(replay, policy);
        const centroid = VoiceSplit.normalizedMeanOf(patientPhrases.map((phrase) => phrase.vector));
        if (centroid === null) {
            return null;
        }
        const confidence = patientPhrases.reduce((sum, phrase) => sum + phrase.confidence, 0) / patientPhrases.length;
        this.logger.debug('[EncounterDiarizer] patient fingerprint', {
            nbPhrases: patientPhrases.length,
            confidence,
        });

        return Biocode.forPatient(centroid, patientRotation, confidence);
    }

    /** The phrases that vote for the patient fingerprint: labeled patient,
     * long enough, and a confident split win. */
    private getPatientPhrasesOf(replay: SpeakerReplay, policy: DiarizationPolicy): PatientPhrase[] {
        const { voiceprints, split, voiceLabels } = replay;
        const phrases: PatientPhrase[] = [];
        voiceprints.forEach((voiceprint, index) => {
            const assignment = split.assignments[index];
            const isPatientVoice = voiceLabels[assignment.voiceIndex] === VoiceLabel.PATIENT;
            const isLongEnough = voiceprint.voiceprintMs >= policy.minPhraseMs;
            if (isPatientVoice && isLongEnough && split.isConfident(index)) {
                phrases.push({ vector: voiceprint.vector, confidence: assignment.confidence });
            }
        });

        return phrases;
    }

    /** Replays the recording once, measures one CAM++ voiceprint per phrase,
     * splits the long ones into the session's own voices and labels every
     * phrase from its voice. */
    private async buildTimeline(
        encryptedPath: string,
        voiceReference: TherapistVoiceReference,
        policy: DiarizationPolicy,
    ): Promise<SpeakerReplay> {
        const voiceprints = await this.measureVoiceprints(encryptedPath);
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

    /** One raw CAM++ embedding per phrase of the replay. */
    private async measureVoiceprints(encryptedPath: string): Promise<PhraseVoiceprint[]> {
        const voiceprints: PhraseVoiceprint[] = [];
        let embeddingMs = 0;

        for await (const asrInput of this.inputSource.cutAll(encryptedPath, new PipelineTimings())) {
            for (const segment of asrInput.getSegments()) {
                const embeddingStartedAt = Date.now();
                const speakerVector = await this.speakerVectorExtractor.extract(
                    asrInput.getSamples().subarray(segment.offsetInInput, segment.getEndInInput()),
                );
                embeddingMs += Date.now() - embeddingStartedAt;

                const voiceprintMs = (segment.nbSamples / asrInput.getSampleRateHz()) * 1000;
                voiceprints.push(
                    new PhraseVoiceprint(
                        segment.startMs,
                        segment.endMs,
                        voiceprintMs,
                        asrInput.voicedMs,
                        speakerVector.vector,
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
        this.logNamingDecision(similarities, policy, therapistVoiceIndex);

        return split.centroids.map((_, nbVoice) =>
            nbVoice === therapistVoiceIndex ? VoiceLabel.THERAPIST : VoiceLabel.PATIENT,
        );
    }

    /** The observable of the naming decision: what the two centroids actually
     * scored against the enrolled therapist, and why the floor or the margin
     * kept the session unnamed when they did. */
    private logNamingDecision(
        similarities: readonly number[],
        policy: DiarizationPolicy,
        therapistVoiceIndex: number | null,
    ): void {
        const ranked = [...similarities].sort((left, right) => right - left);
        const bestSim = ranked[0];
        if (bestSim === undefined) {
            return;
        }
        const secondSim = ranked[1] ?? bestSim;
        const decision =
            therapistVoiceIndex !== null
                ? 'named'
                : bestSim <= policy.therapistNamingFloor
                  ? 'rejected-floor'
                  : 'rejected-margin';
        this.logger.debug('[EncounterDiarizer] centroid naming', {
            bestSim: EncounterDiarizer.roundedTo(bestSim, 4),
            secondSim: EncounterDiarizer.roundedTo(secondSim, 4),
            margin: EncounterDiarizer.roundedTo(bestSim - secondSim, 4),
            floor: policy.therapistNamingFloor,
            minMargin: policy.therapistNamingMargin,
            decision,
        });
    }

    private getSimilarityToTherapist(centroid: VoiceprintVector, voiceReference: TherapistVoiceReference): number {
        // voiceprints and the enrolled biocode live in the raw CAM++ space:
        // the comparison is a plain cosine, no projection on either side
        return VectorMath.cosineOf(centroid, voiceReference.biocode.getVector());
    }

    private logPhrase(voiceprint: PhraseVoiceprint, similarity: number, speakerLabel: string): void {
        this.logger.debug('[EncounterDiarizer] phrase', {
            startMs: voiceprint.startMs,
            endMs: voiceprint.endMs,
            similarity: EncounterDiarizer.roundedTo(similarity, 3),
            vectorSquaredNorm: EncounterDiarizer.roundedTo(VectorMath.squaredSumOf(voiceprint.vector), 4),
            speakerLabel,
        });
    }

    private static roundedTo(value: number, decimals: number): number {
        const unit = 10 ** decimals;

        return Math.round(value * unit) / unit;
    }

    /** The voice clearing the naming floor with a margin over the runner-up;
     * a lone voice answers to the floor alone. */
    private static therapistVoiceOf(similarities: readonly number[], policy: DiarizationPolicy): number | null {
        const ranked = [...similarities].sort((left, right) => right - left);
        const bestSimilarity = ranked[0];
        if (bestSimilarity === undefined || bestSimilarity <= policy.therapistNamingFloor) {
            return null;
        }
        const runnerUpSimilarity = ranked[1];
        if (runnerUpSimilarity !== undefined && bestSimilarity - runnerUpSimilarity < policy.therapistNamingMargin) {
            return null;
        }

        return similarities.indexOf(bestSimilarity);
    }
}
