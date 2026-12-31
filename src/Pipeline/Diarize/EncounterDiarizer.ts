import type { AppLogger } from '@/Core/AppLogger';
import type { TimedText } from '@/InferenceModel/Asr';
import type { TherapistVoiceReference } from '@/InferenceModel/SpeakerRecognition';
import { Biocode } from '@/InferenceModel/SpeakerRecognition';
import type { ProjectionMatrix } from '@/Math';
import { DiarizationCalibration } from './Value/DiarizationCalibration';
import { DiarizationResult } from './Value/DiarizationResult';
import type { VoiceprintVector } from './Value/PhraseVoiceprint';
import type { ReplayReading } from './Value/ReplayReading';
import type { SpeakerTimeline } from './Value/SpeakerTimeline';
import { TextAttribution } from './Value/TextAttribution';
import { TherapistNamingDecisionKind } from './Value/TherapistNamingDecision';
import { VoiceLabel } from './Value/VoiceLabel';
import type { VoiceRecognizer } from './VoiceRecognizer';
import { VoiceSplitter } from './VoiceSplitter';

/** One phrase voting for the patient fingerprint: its voiceprint and the
 * confidence the split gave it. */
interface PatientPhrase {
    vector: VoiceprintVector;
    confidence: number;
}

/**
 * EncounterDiarizer - second pipeline pass: attributes each dated text job
 * to the therapist or the patient, from the voice recognition of the
 * encrypted recording replay (VoiceRecognizer). Each job takes the majority
 * speaker of its interval and keeps its bounds; a job straddling two
 * speakers keeps a diluted confidence; a replay that measured no voice
 * groups every job as patient - zero loss. The patient centroid leaves the
 * session only once transformed: rotated by the therapist's projection key
 * into the persistable biocode the encounter carries forward.
 */
export class EncounterDiarizer {
    public constructor(
        private readonly voiceRecognizer: VoiceRecognizer,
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
    ): Promise<DiarizationResult<TextAttribution>> {
        const calibration = DiarizationCalibration.calibrated();
        const replay = await this.voiceRecognizer.recognize(encryptedPath, voiceReference, calibration);
        const attributed = this.getAttributedJobs(replay.timeline, timedTexts);
        const nbTherapistTexts = attributed.filter((job) => job.speakerLabel === VoiceLabel.THERAPIST).length;
        const nbGrayBandTexts = attributed.filter((job) => job.speakerConfidence < calibration.netMarginAbove).length;

        this.logger.debug('[EncounterDiarizer] jobs attributed', {
            nbJobs: attributed.length,
            nbTherapistTexts,
            nbPatientTexts: attributed.length - nbTherapistTexts,
            nbGrayBandTexts,
        });

        return new DiarizationResult(
            attributed,
            this.getPatientBiocode(replay, calibration, voiceReference.patientRotation),
            replay.voiceprints,
        );
    }

    /** The replay either measured phrase speakers and attributes every job
     * through the timeline, or carries no voice at all and every job groups
     * as patient with a zero confidence - nothing is ever dropped. */
    private getAttributedJobs(timeline: SpeakerTimeline, timedTexts: readonly TimedText[]): TextAttribution[] {
        if (timeline.phraseSpeakers.length === 0) {
            return timedTexts.map((timedText) => new TextAttribution(timedText, VoiceLabel.PATIENT, 0));
        }

        return timedTexts.map((timedText) => timeline.attribute(timedText));
    }

    /** The persistable patient biocode: the centroid of the phrases that
     * voted patient, rotated by the projection key, with their mean
     * confidence. Null when no phrase both measured a patient voice and
     * cleared the gates, or when the therapist naming failed on the margin:
     * two close voices would otherwise fold both speakers into one profile. */
    private getPatientBiocode(
        replay: ReplayReading,
        calibration: DiarizationCalibration,
        patientRotation: ProjectionMatrix,
    ): Biocode | null {
        if (replay.namingDecision.kind === TherapistNamingDecisionKind.RejectedByMargin) {
            return null;
        }
        const patientPhrases = this.getPatientPhrases(replay, calibration);
        const centroid = VoiceSplitter.getNormalizedMean(patientPhrases.map((phrase) => phrase.vector));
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
    private getPatientPhrases(replay: ReplayReading, calibration: DiarizationCalibration): PatientPhrase[] {
        const { voiceprints, split, voiceLabels } = replay;
        const phrases: PatientPhrase[] = [];
        voiceprints.forEach((voiceprint, index) => {
            const assignment = split.assignments[index];
            const isPatientVoice = voiceLabels[assignment.voiceIndex] === VoiceLabel.PATIENT;
            const isLongEnough = voiceprint.voiceprintMs >= calibration.minPhraseMs;
            if (isPatientVoice && isLongEnough && split.isConfident(index)) {
                phrases.push({ vector: voiceprint.vector, confidence: assignment.confidence });
            }
        });

        return phrases;
    }
}
