import type { AppLogger } from '@/Core/AppLogger';
import type {
    SpeakerVectorExtractor,
    TherapistSimilarity,
    TherapistVoiceReference,
} from '@/InferenceModel/SpeakerRecognition';
import { VectorMath } from '@/Math';
import type { RecordingCutter } from '../Cut/RecordingCutter';
import { PipelineStopwatch } from '../Value/PipelineStopwatch';
import type { DiarizationCalibration } from './Value/DiarizationCalibration';
import { PhraseAttribution } from './Value/PhraseAttribution';
import { PhraseVoiceprint } from './Value/PhraseVoiceprint';
import { ReplayReading } from './Value/ReplayReading';
import { SpeakerTimeline } from './Value/SpeakerTimeline';
import { TherapistNamingDecision } from './Value/TherapistNamingDecision';
import { VoiceLabel } from './Value/VoiceLabel';
import type { VoiceSplit } from './Value/VoiceSplit';
import { VoiceSplitter } from './VoiceSplitter';

/**
 * VoiceRecognizer - recognizes the session's voices from a replay of the
 * encrypted recording: one raw unit-length CAM++ voiceprint per phrase (the
 * replay runs through its own RecordingCutter with the diarization calibration,
 * so a voiceprint never mixes voices the way a full ASR segment would), the
 * session's own voices split out of the voiceprints (VoiceSplitter -
 * determined in-session, robust to the room, the microphone and the voice), the voice
 * clearing the enrolled therapist floor with a margin over the runner-up
 * named "therapist" - every other voice groups as "patient", doubt never
 * names one - and each phrase labeled from its voice. The result is the
 * ReplayReading the EncounterDiarizer attributes text jobs from.
 */
export class VoiceRecognizer {
    public constructor(
        private readonly inputSource: RecordingCutter,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
        private readonly logger: AppLogger,
    ) {}

    /** Replays the recording once and reads the session back: the measured
     * voiceprints, the voice split, each voice's label and the labeled
     * phrases. */
    public async recognize(
        encryptedPath: string,
        voiceReference: TherapistVoiceReference,
        calibration: DiarizationCalibration,
    ): Promise<ReplayReading> {
        const voiceprints = await this.measureVoiceprints(encryptedPath);
        const split = VoiceSplitter.split(voiceprints, calibration);
        const namingDecision = this.determineNamingDecision(split, voiceReference, calibration);
        const voiceLabels = VoiceRecognizer.getVoiceLabels(split, namingDecision);
        const phraseSpeakers = this.labelPhrases(voiceprints, split, voiceLabels);

        this.logger.debug('[VoiceRecognizer] timeline built', {
            nbPhrases: phraseSpeakers.length,
            nbVoices: split.centroids.length,
            isSingleVoice: split.isSingleVoice,
        });

        return new ReplayReading(
            SpeakerTimeline.create(phraseSpeakers, calibration),
            voiceprints,
            split,
            voiceLabels,
            namingDecision,
        );
    }

    /** One raw CAM++ embedding per phrase of the replay. */
    private async measureVoiceprints(encryptedPath: string): Promise<PhraseVoiceprint[]> {
        const voiceprints: PhraseVoiceprint[] = [];
        let embeddingMs = 0;

        for await (const asrInput of this.inputSource.cutAll(encryptedPath, new PipelineStopwatch())) {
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

        this.logger.debug('[VoiceRecognizer] voiceprints measured', {
            nbVoiceprints: voiceprints.length,
            embeddingMs,
        });

        return voiceprints;
    }

    /** The label of each of the session's voices: the one clearing the naming
     * floor with a margin over the runner-up is the therapist, every other
     * voice - and all voices when none clears the floor or when the margin
     * cannot separate them (doubt never names a therapist) - is the patient. */
    private static getVoiceLabels(split: VoiceSplit, namingDecision: TherapistNamingDecision): string[] {
        return split.centroids.map((_, nbVoice) =>
            nbVoice === namingDecision.therapistVoiceIndex ? VoiceLabel.THERAPIST : VoiceLabel.PATIENT,
        );
    }

    /** Names the therapist voice against the enrolled reference and logs the observable decision. */
    private determineNamingDecision(
        split: VoiceSplit,
        voiceReference: TherapistVoiceReference,
        calibration: DiarizationCalibration,
    ): TherapistNamingDecision {
        const matches = split.centroids.map((centroid) => voiceReference.similarityTo(centroid));
        const similarities = matches.map((match) => match.similarity);
        const namingDecision = VoiceRecognizer.determineTherapistVoice(similarities, calibration);
        this.logNamingDecision(matches, calibration, namingDecision);

        return namingDecision;
    }

    /** Each phrase takes the label of the voice its split assignment points
     * to - a voice with no label (unresolved naming) falls back to patient. */
    private labelPhrases(
        voiceprints: readonly PhraseVoiceprint[],
        split: VoiceSplit,
        voiceLabels: readonly string[],
    ): PhraseAttribution[] {
        return voiceprints.map((voiceprint, index) => {
            const assignment = split.assignments[index];
            const speakerLabel = voiceLabels[assignment.voiceIndex] ?? VoiceLabel.PATIENT;
            this.logPhrase(voiceprint, assignment.similarity, speakerLabel);

            return new PhraseAttribution(
                voiceprint.startMs,
                voiceprint.endMs,
                speakerLabel,
                assignment.similarity,
                assignment.confidence,
                voiceprint.voiceprintMs,
                assignment.margin,
            );
        });
    }

    /** The observable of the naming decision: what the two centroids actually
     * scored against the enrolled therapist (each against its best reference,
     * close or far), and why the floor or the margin kept the session unnamed
     * when they did. */
    private logNamingDecision(
        matches: readonly TherapistSimilarity[],
        calibration: DiarizationCalibration,
        namingDecision: TherapistNamingDecision,
    ): void {
        const ranked = [...matches].sort((left, right) => right.similarity - left.similarity);
        const best = ranked[0];
        if (best === undefined) {
            return;
        }
        const second = ranked[1] ?? best;
        const margin = best.similarity - second.similarity;
        this.logger.debug('[VoiceRecognizer] centroid naming', {
            bestSim: best.similarity,
            secondSim: second.similarity,
            margin,
            floor: calibration.therapistNamingFloor,
            minMargin: calibration.therapistNamingMargin,
            decision: namingDecision.kind,
            bestReference: best.distance,
            references: matches.map((match) => match.distance),
        });
    }

    private logPhrase(voiceprint: PhraseVoiceprint, similarity: number, speakerLabel: string): void {
        this.logger.debug('[VoiceRecognizer] phrase', {
            startMs: voiceprint.startMs,
            endMs: voiceprint.endMs,
            similarity,
            vectorSquaredNorm: VectorMath.getSquaredSum(voiceprint.vector),
            speakerLabel,
        });
    }

    /** The voice determined to be the therapist: the one clearing the naming
     * floor with a margin over the runner-up (a lone voice answers to the
     * floor alone); the decision carries the rejection reason when doubt
     * wins and no voice can be determined. */
    private static determineTherapistVoice(
        similarities: readonly number[],
        calibration: DiarizationCalibration,
    ): TherapistNamingDecision {
        const ranked = [...similarities].sort((left, right) => right - left);
        const bestSimilarity = ranked[0];
        if (bestSimilarity === undefined || bestSimilarity <= calibration.therapistNamingFloor) {
            return TherapistNamingDecision.rejectedByFloor();
        }
        const runnerUpSimilarity = ranked[1];
        if (
            runnerUpSimilarity !== undefined &&
            bestSimilarity - runnerUpSimilarity < calibration.therapistNamingMargin
        ) {
            return TherapistNamingDecision.rejectedByMargin();
        }

        return TherapistNamingDecision.named(similarities.indexOf(bestSimilarity));
    }
}
