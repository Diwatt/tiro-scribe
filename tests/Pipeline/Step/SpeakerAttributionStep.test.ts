/**
 * SpeakerAttributionStep tests: one job per encounter attributes every turn
 * through the diarizer (labels and confidences move, text, bounds and the
 * segment plan stay), hands the measured patient biocode to the matcher, the
 * replay is idempotent, a missing therapist completes the job without
 * touching the turns, and clearOutput resets the attribution only - the asr
 * output is never re-run.
 */

import { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { StepKey } from '@/Entity/Value/StepKey';
import { Transcription } from '@/Entity/Transcription';
import type { AppLogger } from '@/Core/AppLogger';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import type { TherapistVoiceReferenceLoader } from '@/Pipeline/Diarize/TherapistVoiceReferenceLoader';
import { Vad } from '@/InferenceModel/Vad';
import { Biocode, SpeakerId, TherapistVoiceReference } from '@/InferenceModel/SpeakerRecognition';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import type { EncounterDiarizerFactory } from '@/Pipeline/Diarize/EncounterDiarizerFactory';
import { TurnSpeakerReviser } from '@/Pipeline/Diarize/TurnSpeakerReviser';
import { EncounterDiarizer } from '@/Pipeline/Diarize/EncounterDiarizer';
import { DiarizationResult } from '@/Pipeline/Diarize/Value/DiarizationResult';
import { TextAttribution } from '@/Pipeline/Diarize/Value/TextAttribution';
import { VadProbabilityTrack } from '@/Entity/Value/VadProbabilityTrack';
import { SpeakerAttributionStep } from '@/Pipeline/Step/SpeakerAttributionStep';
import type { PatientMatcher } from '@/Pipeline/Diarize/PatientMatcher';
import { VadStep } from '@/Pipeline/Step/VadStep';
import { TimedText } from '@/InferenceModel/Asr';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', encryptedAudioPaths: ['recordings/encounter-1.dat'] });

const makePatientMatcher = (): PatientMatcher =>
    ({ attachMatchingPatient: jest.fn(async (): Promise<void> => {}) }) as unknown as PatientMatcher;

const makeTranscription = (): Transcription =>
    new Transcription({
        encounterId: 'encounter-1',
        modelName: 'asr-whisper-large-v3-turbo-int8',
        modelVersion: '8da8w-v2',
        speechTurns: [
            new SpeechTurn('turn-1', 0, 800, 'first', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0)),
            new SpeechTurn('turn-2', 1200, 2500, 'second', 0.8, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 1)),
        ],
    });

class FakeDiarizer {
    public readonly labels: string[];
    public readonly patientBiocode: Biocode | null;
    public readonly attributeSpeakers: jest.Mock;

    public constructor(labels: readonly string[], patientBiocode: Biocode | null = null) {
        this.labels = [...labels];
        this.patientBiocode = patientBiocode;
        this.attributeSpeakers = jest.fn(
            async (timedTexts: readonly TimedText[]): Promise<DiarizationResult<TextAttribution>> =>
                new DiarizationResult(
                    timedTexts.map(
                        (timedText, index) =>
                            new TextAttribution(timedText, this.labels[index] ?? 'patient', index === 1 ? 0.4 : 1),
                    ),
                    this.patientBiocode,
                ),
        );
    }
}

class FakeDiarizerFactory {
    public readonly diarizer: FakeDiarizer;
    public readonly create: jest.Mock;

    public constructor(diarizer: FakeDiarizer) {
        this.diarizer = diarizer;
        this.create = jest.fn(async (): Promise<EncounterDiarizer> => this.diarizer as unknown as EncounterDiarizer);
    }
}

const makeVoiceReference = (): TherapistVoiceReference => ({ therapistUuid: 'therapist-1' }) as TherapistVoiceReference;

const makeVadTrackRepository = (track: VadProbabilityTrack | null = null): EncounterVadTrackRepository =>
    ({
        findTrack: jest.fn(async (): Promise<VadProbabilityTrack | null> => track),
    }) as unknown as EncounterVadTrackRepository;

const makeModels = (): ReservedModelCollection =>
    ReservedModelCollection.create(
        new Map([
            [Vad.CAPABILITY, { name: 'fake-vad' }],
            [SpeakerId.CAPABILITY, { name: 'fake-campp' }],
        ]),
    );

describe('SpeakerAttributionStep', () => {
    const TARGET = new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS);

    const makeStep = (
        repository: EncounterRepository,
        enrollment: TherapistVoiceReferenceLoader,
        factory: EncounterDiarizerFactory,
        patientMatcher: PatientMatcher = makePatientMatcher(),
        vadTrackRepository: EncounterVadTrackRepository = makeVadTrackRepository(),
    ): SpeakerAttributionStep =>
        new SpeakerAttributionStep(
            factory,
            enrollment,
            repository,
            vadTrackRepository,
            patientMatcher,
            new TurnSpeakerReviser(makeLogger()),
            makeLogger(),
        );

    const makeRepository = (transcription: Transcription | null): EncounterRepository =>
        ({
            findOne: jest.fn(async (): Promise<Encounter> => makeEncounter()),
            existsTranscription: jest.fn(async (): Promise<boolean> => transcription !== null),
            findTranscription: jest.fn(async (): Promise<Transcription | null> => transcription),
            applySpeakerAttribution: jest.fn(async (): Promise<void> => {}),
            resetSpeakerAttribution: jest.fn(async (): Promise<void> => {
                transcription?.resetSpeakerAttribution();
            }),
        }) as unknown as EncounterRepository;

    const makeEnrollment = (reference: TherapistVoiceReference | null): TherapistVoiceReferenceLoader =>
        ({ load: jest.fn(async (): Promise<TherapistVoiceReference | null> => reference) }) as unknown as TherapistVoiceReferenceLoader;

    it('declares the speaker-attribution job: asr dependency, clip cursor, vad and speaker_id requirements', () => {
        const step = makeStep(
            makeRepository(makeTranscription()),
            makeEnrollment(makeVoiceReference()),
            new FakeDiarizerFactory(new FakeDiarizer(['therapist'])) as unknown as EncounterDiarizerFactory,
        );

        expect(step.key).toBe(StepKey.SpeakerAttribution);
        expect(step.dependsOn).toEqual([StepKey.Asr]);
        expect(step.modelVersion).toBe('speaker-campp@1.2.0');
        expect(step.supersededVersions).toEqual(['speaker-campp@1.1.0']);
        expect(step.cursorUnit).toBe('clipIndex');
        expect(step.isCoveredByExistingTranscription).toBe(false);
        expect(step.requirements.capabilities).toEqual([Vad.CAPABILITY, SpeakerId.CAPABILITY]);
        expect(step.requirements.estimatedRamBytes).toBeGreaterThan(VadStep.ESTIMATED_RAM_BYTES);
    });

    it('attributes every turn and persists the outcome, keeping text, bounds and the segment plan', async () => {
        const transcription = makeTranscription();
        const repository = makeRepository(transcription);
        const factory = new FakeDiarizerFactory(new FakeDiarizer(['therapist', 'patient']));
        const step = makeStep(repository, makeEnrollment(makeVoiceReference()), factory as unknown as EncounterDiarizerFactory);

        const newCursor = await step.runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(),
            new AbortController().signal,
        );

        expect(newCursor).toBe(1);
        expect(factory.create).toHaveBeenCalledWith(makeModels(), null);
        const [persistedEncounter, persistedTurns] = (repository.applySpeakerAttribution as jest.Mock).mock
            .calls[0] as unknown as [Encounter, SpeechTurn[]];
        expect(persistedEncounter.getUuid()).toBe('encounter-1');
        expect(persistedTurns.map((turn) => turn.speakerLabel)).toEqual(['therapist', 'patient']);
        expect(persistedTurns.map((turn) => turn.speakerConfidence)).toEqual([1, 0.4]);
        expect(persistedTurns.map((turn) => turn.id)).toEqual(['turn-1', 'turn-2']);
        expect(persistedTurns.map((turn) => turn.text)).toEqual(['first', 'second']);
        expect(persistedTurns.map((turn) => [turn.startTime, turn.endTime])).toEqual([
            [0, 800],
            [1200, 2500],
        ]);
        expect(persistedTurns.map((turn) => turn.segmentIndex)).toEqual([0, 1]);
    });

    it('hands the persisted vad probability track to the diarizer factory', async () => {
        const transcription = makeTranscription();
        const repository = makeRepository(transcription);
        const factory = new FakeDiarizerFactory(new FakeDiarizer(['therapist']));
        const track = new VadProbabilityTrack(Float32Array.from([0.1, 0.9, 0.2]));
        const vadTrackRepository = makeVadTrackRepository(track);
        const step = makeStep(
            repository,
            makeEnrollment(makeVoiceReference()),
            factory as unknown as EncounterDiarizerFactory,
            makePatientMatcher(),
            vadTrackRepository,
        );

        await step.runJob('encounter-1', 0, TARGET, makeModels(), new AbortController().signal);

        expect(vadTrackRepository.findTrack).toHaveBeenCalledWith('encounter-1', VadStep.MODEL_VERSION);
        expect(factory.create).toHaveBeenCalledWith(makeModels(), track);
    });

    it('falls back to the live vad pass when no persisted vad track exists', async () => {
        const transcription = makeTranscription();
        const repository = makeRepository(transcription);
        const factory = new FakeDiarizerFactory(new FakeDiarizer(['therapist']));
        const vadTrackRepository = makeVadTrackRepository(null);
        const step = makeStep(
            repository,
            makeEnrollment(makeVoiceReference()),
            factory as unknown as EncounterDiarizerFactory,
            makePatientMatcher(),
            vadTrackRepository,
        );

        const newCursor = await step.runJob('encounter-1', 0, TARGET, makeModels(), new AbortController().signal);

        expect(newCursor).toBe(1);
        expect(factory.create).toHaveBeenCalledWith(makeModels(), null);
        expect(repository.applySpeakerAttribution).toHaveBeenCalled();
    });

    it('falls back to the live vad pass on a legacy vad track from another model version without touching it', async () => {
        const transcription = makeTranscription();
        const repository = makeRepository(transcription);
        const factory = new FakeDiarizerFactory(new FakeDiarizer(['therapist']));
        const legacyTrack = new VadProbabilityTrack(Float32Array.from([0.1, 0.9, 0.2]));
        const findTrack = jest.fn(async (_encounterId: string, version: string) =>
            version === 'silero-vad@5' ? legacyTrack : null,
        );
        const vadTrackRepository = { findTrack } as unknown as EncounterVadTrackRepository;
        const step = makeStep(
            repository,
            makeEnrollment(makeVoiceReference()),
            factory as unknown as EncounterDiarizerFactory,
            makePatientMatcher(),
            vadTrackRepository,
        );

        const newCursor = await step.runJob('encounter-1', 0, TARGET, makeModels(), new AbortController().signal);

        expect(newCursor).toBe(1);
        expect(findTrack).toHaveBeenCalledWith('encounter-1', VadStep.MODEL_VERSION);
        expect(VadStep.MODEL_VERSION).toBe('silero-vad@6.3');
        expect(factory.create).toHaveBeenCalledWith(makeModels(), null);
        expect(repository.applySpeakerAttribution).toHaveBeenCalled();
    });

    it('replays idempotently: a second run re-attributes the stored turns without duplicating them', async () => {
        const transcription = makeTranscription();
        const repository = makeRepository(transcription);
        const factory = new FakeDiarizerFactory(new FakeDiarizer(['patient', 'therapist']));
        const step = makeStep(repository, makeEnrollment(makeVoiceReference()), factory as unknown as EncounterDiarizerFactory);
        const models = makeModels();

        await step.runJob('encounter-1', 0, TARGET, models, new AbortController().signal);
        const nbPersistCalls = (repository.applySpeakerAttribution as jest.Mock).mock.calls.length;
        await step.runJob('encounter-1', 0, TARGET, models, new AbortController().signal);

        expect((repository.applySpeakerAttribution as jest.Mock).mock.calls).toHaveLength(nbPersistCalls + 1);
        const persistedTurns = (repository.applySpeakerAttribution as jest.Mock).mock.calls[1][1] as SpeechTurn[];
        expect(persistedTurns).toHaveLength(2);
        expect(persistedTurns.map((turn) => turn.speakerLabel)).toEqual(['patient', 'therapist']);
    });

    it('completes without attributing when no therapist is enrolled', async () => {
        const repository = makeRepository(makeTranscription());
        const factory = new FakeDiarizerFactory(new FakeDiarizer(['therapist']));
        const patientMatcher = makePatientMatcher();
        const step = makeStep(repository, makeEnrollment(null), factory as unknown as EncounterDiarizerFactory, patientMatcher);

        const newCursor = await step.runJob('encounter-1', 0, TARGET, makeModels(), new AbortController().signal);

        expect(newCursor).toBe(1);
        expect(factory.create).not.toHaveBeenCalled();
        expect(repository.applySpeakerAttribution).not.toHaveBeenCalled();
        expect(patientMatcher.attachMatchingPatient).not.toHaveBeenCalled();
    });

    it('hands the measured patient biocode to the matcher once the attribution is persisted', async () => {
        const repository = makeRepository(makeTranscription());
        const patientMatcher = makePatientMatcher();
        const patientBiocode = new Biocode([0.5, 0.5], 1);
        const step = makeStep(
            repository,
            makeEnrollment(makeVoiceReference()),
            new FakeDiarizerFactory(new FakeDiarizer(['patient'], patientBiocode)) as unknown as EncounterDiarizerFactory,
            patientMatcher,
        );

        const newCursor = await step.runJob('encounter-1', 0, TARGET, makeModels(), new AbortController().signal);

        expect(newCursor).toBe(1);
        const [matchedEncounter, matchedBiocode, patientSpeechMs] = (patientMatcher.attachMatchingPatient as jest.Mock)
            .mock.calls[0] as unknown as [Encounter, Biocode, number];
        expect(matchedEncounter.getUuid()).toBe('encounter-1');
        expect(matchedBiocode.getVector()).toEqual([0.5, 0.5]);
        expect(patientSpeechMs).toBe(2_100);
        expect(repository.applySpeakerAttribution).toHaveBeenCalled();
    });

    it('persists the attribution without matching when no patient voice was measured', async () => {
        const repository = makeRepository(makeTranscription());
        const patientMatcher = makePatientMatcher();
        const step = makeStep(
            repository,
            makeEnrollment(makeVoiceReference()),
            new FakeDiarizerFactory(new FakeDiarizer(['patient'])) as unknown as EncounterDiarizerFactory,
            patientMatcher,
        );

        const newCursor = await step.runJob('encounter-1', 0, TARGET, makeModels(), new AbortController().signal);

        expect(newCursor).toBe(1);
        expect(patientMatcher.attachMatchingPatient).not.toHaveBeenCalled();
        expect(repository.applySpeakerAttribution).toHaveBeenCalled();
    });

    it('returns the cursor untouched when the asr output is missing', async () => {
        const repository = makeRepository(null);
        const factory = new FakeDiarizerFactory(new FakeDiarizer(['therapist']));
        const step = makeStep(
            repository,
            makeEnrollment(makeVoiceReference()),
            factory as unknown as EncounterDiarizerFactory,
        );

        const newCursor = await step.runJob('encounter-1', 0, TARGET, makeModels(), new AbortController().signal);

        expect(newCursor).toBe(0);
        expect(factory.create).not.toHaveBeenCalled();
    });

    it('persists nothing when the job is aborted', async () => {
        const controller = new AbortController();
        controller.abort();
        const repository = makeRepository(makeTranscription());
        const factory = new FakeDiarizerFactory(new FakeDiarizer(['therapist']));
        const step = makeStep(
            repository,
            makeEnrollment(makeVoiceReference()),
            factory as unknown as EncounterDiarizerFactory,
        );

        const newCursor = await step.runJob('encounter-1', 0, TARGET, makeModels(), controller.signal);

        expect(newCursor).toBe(0);
        expect(factory.create).not.toHaveBeenCalled();
        expect(repository.applySpeakerAttribution).not.toHaveBeenCalled();
    });

    it('isJobReady answers ready once at cursor zero with an asr output, never past it', async () => {
        const repository = makeRepository(makeTranscription());
        const step = makeStep(
            repository,
            makeEnrollment(null),
            new FakeDiarizerFactory(new FakeDiarizer(['therapist'])) as unknown as EncounterDiarizerFactory,
        );

        expect(await step.isJobReady('encounter-1', 0)).toBe(true);
        expect(await step.isJobReady('encounter-1', 1)).toBe(false);
        (repository.existsTranscription as jest.Mock).mockImplementationOnce(async () => false);
        expect(await step.isJobReady('encounter-1', 0)).toBe(false);
    });

    it('hasPersistedOutput answers whether at least one turn carries an attribution', async () => {
        const attributed = makeTranscription();
        attributed.applySpeakerAttribution([
            SpeechTurn.withAttribution(attributed.getSpeechTurns()[0], 'therapist', 1, null),
            SpeechTurn.withAttribution(attributed.getSpeechTurns()[1], 'patient', 0.5, null),
        ]);
        const repository = makeRepository(attributed);
        const step = makeStep(
            repository,
            makeEnrollment(null),
            new FakeDiarizerFactory(new FakeDiarizer(['therapist'])) as unknown as EncounterDiarizerFactory,
        );

        expect(await step.hasPersistedOutput('encounter-1')).toBe(true);

        const unattributed = makeTranscription();
        (repository.findTranscription as jest.Mock).mockImplementationOnce(async () => unattributed);
        expect(await step.hasPersistedOutput('encounter-1')).toBe(false);
    });

    it('clearOutput resets the attribution only: the text and bounds stay for the replay', async () => {
        const transcription = makeTranscription();
        transcription.applySpeakerAttribution([
            SpeechTurn.withAttribution(transcription.getSpeechTurns()[0], 'therapist', 1, null),
            SpeechTurn.withAttribution(transcription.getSpeechTurns()[1], 'patient', 0.5, null),
        ]);
        const repository = makeRepository(transcription);
        const step = makeStep(
            repository,
            makeEnrollment(null),
            new FakeDiarizerFactory(new FakeDiarizer(['therapist'])) as unknown as EncounterDiarizerFactory,
        );

        await step.clearOutput('encounter-1');

        expect(transcription.hasSpeakerAttribution()).toBe(false);
        expect(transcription.getSpeechTurns().map((turn) => turn.speakerLabel)).toEqual([
            SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
            SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
        ]);
        expect(transcription.getSpeechTurns().map((turn) => turn.text)).toEqual(['first', 'second']);
        expect(transcription.getSpeechTurns().map((turn) => [turn.startTime, turn.endTime])).toEqual([
            [0, 800],
            [1200, 2500],
        ]);
        expect(transcription.getSpeechTurns().map((turn) => turn.segmentIndex)).toEqual([0, 1]);
    });
});
