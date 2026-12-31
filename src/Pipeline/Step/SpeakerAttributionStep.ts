import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/Value/StepKey';
import type { Transcription } from '@/Entity/Transcription';
import { PipelineException } from '@/Exception';
import { TimedText } from '@/InferenceModel/Asr';
import { SpeakerId, SpeakerModelContract, type TherapistVoiceReference } from '@/InferenceModel/SpeakerRecognition';
import { Vad } from '@/InferenceModel/Vad';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import type { EncounterDiarizer } from '../Diarize/EncounterDiarizer';
import { EncounterDiarizerFactory } from '../Diarize/EncounterDiarizerFactory';
import { PatientMatcher } from '../Diarize/PatientMatcher';
import { TherapistVoiceReferenceLoader } from '../Diarize/TherapistVoiceReferenceLoader';
import { TurnSpeakerReviser } from '../Diarize/TurnSpeakerReviser';
import { DiarizationResult } from '../Diarize/Value/DiarizationResult';
import { VoiceLabel } from '../Diarize/Value/VoiceLabel';
import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepDemand } from '../Throttle/Value/StepDemand';
import type { Step } from './Step';
import { VadStep } from './VadStep';

/**
 * SpeakerAttributionStep - the per-encounter diarization pass: ONE job
 * attributes every transcribed turn of the encounter (the diarization replays
 * the encrypted recording once, so the job is the whole encounter and the
 * cursor moves 0 -> 1). It consumes the asr step's transcription row - only
 * the speaker label and confidence of each turn move, the text, the bounds
 * and the segment plan stay. The diarization replay consumes the batch vad
 * pass's persisted speech probabilities when present and re-runs the VAD
 * otherwise (a legacy encounter or a live capture whose offline pass never
 * produced a track). Without an enrolled therapist the job completes with
 * every turn left unattributed: the attribution is a business feature, not a
 * precondition of the transcript.
 */
export class SpeakerAttributionStep implements Step {
    /** The artifact identity the diarization carries: changing the speaker
     * model invalidates THIS step only - the asr output is never re-run. */
    public static readonly MODEL_VERSION = SpeakerModelContract.MODEL_VERSION;
    /** [TO BE CALIBRATED ON DEVICE] the CAM++ encoder plus mel buffers. */
    public static readonly CAMPP_ESTIMATED_RAM_BYTES = 96_000_000;
    /** The job holds the vad and the CAM++ models at once: their RAM adds up
     * in the throttle. */
    public static readonly ESTIMATED_RAM_BYTES =
        VadStep.ESTIMATED_RAM_BYTES + SpeakerAttributionStep.CAMPP_ESTIMATED_RAM_BYTES;

    public readonly key = StepKey.SpeakerAttribution;
    public readonly dependsOn: readonly StepKey[] = [StepKey.Asr];
    public readonly cursorUnit = CursorUnit.ClipIndex;
    public readonly modelVersion = SpeakerAttributionStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = false;
    public readonly isAudioRequired = true;
    public readonly supersededVersions: readonly string[] = ['speaker-campp@1.1.0'];
    public readonly requirements: StepDemand = new StepDemand({
        capabilities: [Vad.CAPABILITY, SpeakerId.CAPABILITY],
        estimatedRamBytes: SpeakerAttributionStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    public constructor(
        private readonly diarizerFactory: EncounterDiarizerFactory,
        private readonly therapistVoiceReferenceLoader: TherapistVoiceReferenceLoader,
        private readonly encounterRepository: EncounterRepository,
        private readonly vadTrackRepository: EncounterVadTrackRepository,
        private readonly patientMatcher: PatientMatcher,
        private readonly hybridSpeakerPass: TurnSpeakerReviser,
        private readonly logger: AppLogger,
    ) {}

    public isEnabledFor(): boolean {
        return true;
    }

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        const transcription = await this.findTranscription(encounterId);

        return transcription?.hasSpeakerAttribution() ?? false;
    }

    public async getPersistedCursor(_encounter: Encounter): Promise<number> {
        return 0;
    }

    /** One job per encounter: ready at cursor zero once the asr output
     * exists, and never again past it. */
    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        if (cursor !== 0) {
            return false;
        }

        return this.encounterRepository.existsTranscription(encounterId);
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModelCollection,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything: the job persists nothing
        }
        const encounter = await this.requireEncounter(encounterId);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        if (transcription == null) {
            return cursor; // the asr output vanished under the item: nothing to attribute
        }
        const voiceReference = await this.therapistVoiceReferenceLoader.load();
        if (voiceReference === null) {
            this.logger.debug('[SpeakerAttributionStep] encounter left unattributed', {
                encounterUuid: encounterId,
                reason: 'no enrolled therapist',
            });

            return cursor + 1;
        }

        const encryptedPath = this.getEncryptedPath(encounter);
        const probabilityTrack = await this.vadTrackRepository.findTrack(encounterId, VadStep.MODEL_VERSION);
        this.logger.debug('[SpeakerAttributionStep] diarization replay', {
            encounterUuid: encounterId,
            hasPersistedVadTrack: probabilityTrack !== null,
        });
        const diarizer = await this.diarizerFactory.create(models, probabilityTrack);
        const diarization = await this.attributeTurns(transcription, encryptedPath, voiceReference, diarizer);
        await this.encounterRepository.applySpeakerAttribution(encounter, diarization.attributedTurns);
        if (diarization.patientBiocode === null) {
            this.logger.debug('[SpeakerAttributionStep] encounter carries no patient biocode', {
                encounterUuid: encounterId,
                reason: 'no measured patient phrase',
            });

            return cursor + 1;
        }
        const patientSpeechMs = diarization.attributedTurns
            .filter((turn) => turn.speakerLabel === VoiceLabel.PATIENT)
            .reduce((total, turn) => total + Math.max(0, turn.endTime - turn.startTime), 0);
        await this.patientMatcher.attachMatchingPatient(encounter, diarization.patientBiocode, patientSpeechMs);

        this.logger.debug('[SpeakerAttributionStep] encounter attributed', {
            encounterUuid: encounterId,
            nbTurns: diarization.attributedTurns.length,
            nbTherapistTurns: diarization.attributedTurns.filter((turn) => turn.speakerLabel === VoiceLabel.THERAPIST)
                .length,
        });

        return cursor + 1;
    }

    /** The attribution only: the turns go back to unattributed, the text and
     * bounds stay - a replayed diarization never re-runs the asr. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.encounterRepository.resetSpeakerAttribution(encounterId);
    }

    private async attributeTurns(
        transcription: Transcription,
        encryptedPath: string,
        voiceReference: TherapistVoiceReference,
        diarizer: EncounterDiarizer,
    ): Promise<DiarizationResult<SpeechTurn>> {
        const turns = transcription.getSpeechTurns();
        const timedTexts: TimedText[] = turns.map((turn) => new TimedText(turn.startTime, turn.endTime, turn.text));
        const diarization = await diarizer.attributeSpeakers(timedTexts, encryptedPath, voiceReference);
        if (diarization.attributedTurns.length !== turns.length) {
            throw new PipelineException(
                `The diarizer returned ${diarization.attributedTurns.length} labels for ${turns.length} turns of the encounter`,
            );
        }
        const attributedTurns = turns.map((turn, index) => {
            const attributed = diarization.attributedTurns[index];

            return SpeechTurn.withAttribution(
                turn,
                attributed.speakerLabel,
                attributed.speakerConfidence,
                attributed.evidence,
            );
        });
        const revised = this.hybridSpeakerPass.revise(attributedTurns, diarization.voiceprints);
        if (revised.size === 0) {
            return new DiarizationResult(attributedTurns, diarization.patientBiocode);
        }
        this.logger.debug('[SpeakerAttributionStep] session-wide correction', {
            nbRevised: revised.size,
            nbTurns: attributedTurns.length,
        });

        return new DiarizationResult(
            attributedTurns.map((turn, index) =>
                revised.has(index)
                    ? SpeechTurn.withAttribution(
                          turn,
                          revised.get(index) as string,
                          turn.speakerConfidence,
                          turn.speakerEvidence,
                      )
                    : turn,
            ),
            diarization.patientBiocode,
        );
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The speaker attribution step found no encounter ${encounterId}`);
        }

        return encounter;
    }

    private getEncryptedPath(encounter: Encounter): string {
        const encryptedPath = encounter.getEncryptedAudioPaths()[0];
        if (encryptedPath == null || encryptedPath === '') {
            throw new PipelineException(`The encounter ${encounter.getUuid()} carries no encrypted audio path`);
        }

        return encryptedPath;
    }

    private async findTranscription(encounterId: string): Promise<Transcription | null> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });

        return encounter == null ? null : this.encounterRepository.findTranscription(encounter);
    }
}

Container.register(
    SpeakerAttributionStep,
    () =>
        new SpeakerAttributionStep(
            Container.get(EncounterDiarizerFactory),
            Container.get(TherapistVoiceReferenceLoader),
            Container.get(EncounterRepository),
            Container.get(EncounterVadTrackRepository),
            Container.get(PatientMatcher),
            Container.get(TurnSpeakerReviser),
            Container.get(AppLogger),
        ),
);

Container.register(TurnSpeakerReviser, () => new TurnSpeakerReviser(Container.get(AppLogger)));
