import { AppLogger } from '@/Core/AppLogger';
import { Encounter, SpeechTurn } from '@/Entity';
import { Transcription } from '@/Entity/Transcription';
import { Biocode } from '@/InferenceModel/Speaker';
import { PipelineTimings } from '../../src/Pipeline/PipelineTimings';
import { EncounterDiarization } from '../../src/Pipeline/EncounterDiarization';
import { StreamTranscription } from '../../src/Pipeline/StreamTranscription';
import { EncounterTranscribe } from '../../src/DevConsole/State/EncounterTranscribe';
import type { StreamTranscriber } from '../../src/Pipeline/StreamTranscriber';
import type { StreamTranscriberFactory } from '../../src/Pipeline/StreamTranscriberFactory';
import type { EncounterDiarizer } from '../../src/Pipeline/EncounterDiarizer';
import type { EncounterDiarizerFactory } from '../../src/Pipeline/EncounterDiarizerFactory';
import type { EncounterRepository } from '../../src/Repository/EncounterRepository';

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

jest.mock('@/Database/Database', () => ({
    Database: {
        getEntityManager: () => ({
            getRepository: () => mockRepository,
        }),
    },
}));

const mockRepository = { findAll: jest.fn().mockResolvedValue([]) };

class FakeTranscriber {
    public transcribe = jest.fn(async (encryptedPath: string): Promise<StreamTranscription> => {
        return StreamTranscription.create(
            [new SpeechTurn('speechTurn-1', 0, 1200, `transcribed:${encryptedPath}`, 'spk_dev', 1)],
            new PipelineTimings(),
        );
    });
}

class FakeFactory {
    public readonly create: jest.Mock;

    public constructor(public readonly transcriber: FakeTranscriber = new FakeTranscriber()) {
        this.create = jest.fn(async (): Promise<StreamTranscriber> => {
            return this.transcriber as unknown as StreamTranscriber;
        });
    }
}

interface DiarizeDeps {
    diarizerFactory: { create: jest.Mock };
    diarizer: { labelSpeechTurns: jest.Mock };
    projectionFactory: { create: jest.Mock };
    vault: { load: jest.Mock };
    runtime: { getModel: jest.Mock };
}

const makeDiarizeDeps = (): DiarizeDeps => {
    const diarizer = {
        labelSpeechTurns: jest.fn(async (speechTurns: SpeechTurn[]): Promise<EncounterDiarization> => {
            speechTurns.forEach((speechTurn) => {
                speechTurn.speakerLabel = 'therapist';
            });

            return EncounterDiarization.create(speechTurns.length, speechTurns.length, speechTurns.length, 0);
        }),
    };
    const runtime = {
        getModel: jest.fn(async () => ({ getConfig: () => ({ embeddingDim: 4 }) })),
    };

    return {
        diarizer,
        diarizerFactory: { create: jest.fn(async () => diarizer as unknown as EncounterDiarizer) },
        projectionFactory: { create: jest.fn(() => [[1, 0], [0, 1]]) },
        vault: { load: jest.fn(async () => 'master-key') },
        runtime,
    };
};

const makeEncounterRepositoryFake = (): EncounterRepository =>
    ({
        findByEncryptedAudioPath: jest.fn().mockResolvedValue(null),
        findLatest: jest.fn().mockResolvedValue(null),
        findTranscriptionOf: jest.fn().mockResolvedValue(null),
        persist: jest.fn().mockResolvedValue(undefined),
        recordTranscription: jest.fn().mockResolvedValue(undefined),
    }) as unknown as EncounterRepository;

function makeState(
    factory: StreamTranscriberFactory,
    deps?: DiarizeDeps,
    encounterRepository: EncounterRepository = makeEncounterRepositoryFake(),
): EncounterTranscribe {
    if (deps === undefined) {
        return new EncounterTranscribe(factory, undefined, undefined, undefined, undefined, mockLogger, encounterRepository);
    }

    return new EncounterTranscribe(
        factory,
        deps.diarizerFactory as unknown as EncounterDiarizerFactory,
        deps.projectionFactory as never,
        deps.vault as never,
        deps.runtime as never,
        mockLogger,
        encounterRepository,
    );
}

const makeTherapist = (biocode: number[] = [0.5, 0.5, 0.5, 0.5]) => ({
    uuid: 'therapist-uuid-7',
    getBiocode: () => biocode,
    getUuid: () => 'therapist-uuid-7',
});

describe('EncounterTranscribe', () => {
    it('should default the dat path to the device fixtures directory', () => {
        const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory);

        expect(state.datPath$.get()).toContain('speech_thomas_16k.dat');
    });

    it('should transcribe the given encrypted path and expose speechTurns with elapsed time', async () => {
        const factory = new FakeFactory();
        mockRepository.findAll.mockResolvedValue([makeTherapist()]);
        const state = makeState(factory as unknown as StreamTranscriberFactory);

        await state.run('/fixtures/session.dat');

        expect(factory.create).toHaveBeenCalledTimes(1);
        expect(factory.transcriber.transcribe).toHaveBeenCalledWith('/fixtures/session.dat');

        const snapshot = state.state$.get();
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.error).toBeNull();
        expect(snapshot.elapsedMs).not.toBeNull();
        expect(snapshot.elapsedMs as number).toBeGreaterThanOrEqual(0);
        expect(snapshot.speechTurns).toHaveLength(1);
        expect(snapshot.speechTurns[0].text).toBe('transcribed:/fixtures/session.dat');
        expect(snapshot.timings).not.toBeNull();
        expect(snapshot.timings?.getTotalMs()).toBe(0);
        expect(snapshot.diarized).toBe(false);
    });

    it('should persist the transcription on a fresh encounter and expose its uuid', async () => {
        const encounterRepository = makeEncounterRepositoryFake();
        mockRepository.findAll.mockResolvedValue([makeTherapist()]);
        const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, undefined, encounterRepository);

        await state.run('/fixtures/session.dat');

        expect(encounterRepository.findByEncryptedAudioPath).toHaveBeenCalledWith('/fixtures/session.dat');
        expect(encounterRepository.persist).toHaveBeenCalledTimes(1);
        const persistedEncounter = jest.mocked(encounterRepository.persist).mock.calls[0][0] as Encounter;
        expect(persistedEncounter.getEncryptedAudioPaths()).toEqual(['/fixtures/session.dat']);
        expect(persistedEncounter.getTherapistId()).toBe('therapist-uuid-7');
        expect(persistedEncounter.getTotalDuration()).toBe(1200);
        expect(encounterRepository.recordTranscription).toHaveBeenCalledWith(
            persistedEncounter,
            expect.arrayContaining([expect.objectContaining({ endTime: 1200 })]),
            EncounterTranscribe.ASR_MODEL_NAME,
            EncounterTranscribe.ASR_MODEL_VERSION,
        );
        expect(state.encounterUuid$.get()).toBe(persistedEncounter.getUuid());
    });

    it('should reuse the encounter already linked to the encrypted path', async () => {
        const encounterRepository = makeEncounterRepositoryFake();
        const existing = new Encounter({ uuid: 'enc-42', encryptedAudioPaths: ['/fixtures/session.dat'] });
        jest.mocked(encounterRepository.findByEncryptedAudioPath).mockResolvedValue(existing);
        const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, undefined, encounterRepository);

        await state.run('/fixtures/session.dat');

        expect(encounterRepository.persist).toHaveBeenCalledTimes(1);
        expect(encounterRepository.recordTranscription).toHaveBeenCalledWith(
            existing,
            expect.anything(),
            EncounterTranscribe.ASR_MODEL_NAME,
            EncounterTranscribe.ASR_MODEL_VERSION,
        );
        expect(state.encounterUuid$.get()).toBe('enc-42');
    });

    it('should surface factory failures without leaving the state loading', async () => {
        const factory = new FakeFactory();
        factory.create.mockRejectedValueOnce(new Error('model load failed'));
        const state = makeState(factory as unknown as StreamTranscriberFactory);

        await state.run('/fixtures/session.dat');

        const snapshot = state.state$.get();
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.error).toBe('model load failed');
        expect(snapshot.speechTurns).toEqual([]);
    });

    it('should surface transcription failures without leaving the state loading', async () => {
        const factory = new FakeFactory();
        factory.transcriber.transcribe.mockRejectedValueOnce(new Error('decoder failure'));
        const state = makeState(factory as unknown as StreamTranscriberFactory);

        await state.run('/fixtures/session.dat');

        const snapshot = state.state$.get();
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.error).toBe('decoder failure');
        expect(snapshot.speechTurns).toEqual([]);
        expect(snapshot.timings).toBeNull();
    });

    describe('diarizeLast', () => {
        it('labels the last transcription speechTurns against the enrolled therapist biocode', async () => {
            const deps = makeDiarizeDeps();
            mockRepository.findAll.mockResolvedValue([makeTherapist()]);
            const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, deps);

            await state.run('/fixtures/session.dat');
            await state.diarizeLast();

            const snapshot = state.state$.get();
            expect(deps.vault.load).toHaveBeenCalledWith('therapist-uuid-7');
            expect(deps.projectionFactory.create).toHaveBeenCalledWith('master-key', 4);
            expect(deps.diarizer.labelSpeechTurns).toHaveBeenCalledTimes(1);
            const [speechTurns, path, biocode, matrix] = jest.mocked(deps.diarizer.labelSpeechTurns).mock.calls[0];
            expect(path).toBe('/fixtures/session.dat');
            expect(biocode).toBeInstanceOf(Biocode);
            expect((biocode as Biocode).projectedVector).toEqual([0.5, 0.5, 0.5, 0.5]);
            expect(matrix).toEqual([[1, 0], [0, 1]]);
            expect(speechTurns[0].speakerLabel).toBe('therapist');
            expect(snapshot.diarized).toBe(true);
            expect(snapshot.error).toBeNull();
        });

        it('restores the last persisted transcription when the in-memory state is empty', async () => {
            const deps = makeDiarizeDeps();
            mockRepository.findAll.mockResolvedValue([makeTherapist()]);
            const encounterRepository = makeEncounterRepositoryFake();
            const encounter = new Encounter({ uuid: 'enc-9', encryptedAudioPaths: ['/fixtures/restored.dat'] });
            const transcription = new Transcription({
                encounterId: 'enc-9',
                speechTurns: [new SpeechTurn('turn-9', 500, 2500, 'restored turn', 'unassigned', 1)],
            });
            jest.mocked(encounterRepository.findLatest).mockResolvedValue(encounter);
            jest.mocked(encounterRepository.findTranscriptionOf).mockResolvedValue(transcription);
            jest.mocked(encounterRepository.findByEncryptedAudioPath).mockResolvedValue(encounter);
            const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, deps, encounterRepository);

            await state.diarizeLast();

            expect(deps.diarizer.labelSpeechTurns).toHaveBeenCalledTimes(1);
            const [speechTurns, path] = jest.mocked(deps.diarizer.labelSpeechTurns).mock.calls[0];
            expect(speechTurns[0].text).toBe('restored turn');
            expect(path).toBe('/fixtures/restored.dat');
            expect(state.encounterUuid$.get()).toBe('enc-9');
            expect(state.state$.get().diarized).toBe(true);
            expect(encounterRepository.recordTranscription).toHaveBeenCalledWith(
                encounter,
                expect.arrayContaining([expect.objectContaining({ speakerLabel: 'therapist' })]),
                EncounterTranscribe.ASR_MODEL_NAME,
                EncounterTranscribe.ASR_MODEL_VERSION,
            );
        });

        it('skips diarization silently and surfaces the missing therapist on persist', async () => {
            const deps = makeDiarizeDeps();
            mockRepository.findAll.mockResolvedValue([]);
            const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, deps);

            await state.run('/fixtures/session.dat');
            expect(state.state$.get().error).toContain('No active therapist');

            await state.diarizeLast();

            expect(deps.diarizer.labelSpeechTurns).not.toHaveBeenCalled();
            expect(state.state$.get().diarized).toBe(false);
            expect(state.state$.get().error).toBeNull();
        });

        it('surfaces diarization failures without losing the speechTurns', async () => {
            const deps = makeDiarizeDeps();
            deps.vault.load.mockRejectedValueOnce(new Error('master key locked'));
            mockRepository.findAll.mockResolvedValue([makeTherapist()]);
            const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, deps);

            await state.run('/fixtures/session.dat');
            await state.diarizeLast();

            const snapshot = state.state$.get();
            expect(snapshot.error).toBe('master key locked');
            expect(snapshot.speechTurns).toHaveLength(1);
            expect(snapshot.diarized).toBe(false);
        });

        it('does nothing when no transcription ran and nothing is persisted', async () => {
            const deps = makeDiarizeDeps();
            const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, deps);

            await state.diarizeLast();

            expect(deps.diarizer.labelSpeechTurns).not.toHaveBeenCalled();
            expect(deps.vault.load).not.toHaveBeenCalled();
        });
    });
});
