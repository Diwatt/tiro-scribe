import { AppLogger } from '@/Core/AppLogger';
import { Encounter, SpeechTurn } from '@/Entity';
import { Transcription } from '@/Entity/Transcription';
import dayjs from 'dayjs';
import { Asr } from '@/InferenceModel/Model';
import { Biocode, TherapistVoiceReference } from '@/InferenceModel/Speaker';
import { PipelineTimings } from '../../src/Pipeline/PipelineTimings';
import { AttributedDatedText } from '../../src/Pipeline/Diarize/AttributedDatedText';
import { DatedText } from '@/InferenceModel/Asr';
import { StreamTranscription } from '../../src/Pipeline/Transcribe/StreamTranscription';
import { EncounterTranscribe } from '../../src/DevConsole/State/EncounterTranscribe';
import type { StreamTranscriber } from '../../src/Pipeline/Transcribe/StreamTranscriber';
import type { StreamTranscriberFactory } from '../../src/Pipeline/Transcribe/StreamTranscriberFactory';
import type { EncounterDiarizer } from '../../src/Pipeline/Diarize/EncounterDiarizer';
import type { EncounterDiarizerFactory } from '../../src/Pipeline/Diarize/EncounterDiarizerFactory';
import type { EncounterRepository } from '../../src/Repository/EncounterRepository';
import type { TherapistRepository } from '../../src/Repository/TherapistRepository';
import type { TherapistEnrollment } from '../../src/Service/TherapistEnrollment';

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

class FakeTranscriber {
    public transcribe = jest.fn(async (encryptedPath: string): Promise<StreamTranscription> => {
        return new StreamTranscription(
            [new SpeechTurn('speechTurn-1', 0, 1200, `transcribed:${encryptedPath}`, 'spk_dev', 1)],
            new PipelineTimings(),
            Asr.MODEL_NAME,
            Asr.MODEL_VERSION,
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
    enrollment: { findVoiceReference: jest.Mock };
    diarizerFactory: { create: jest.Mock };
    diarizer: { attributeSpeakers: jest.Mock };
}

const makeDiarizeDeps = (): DiarizeDeps => {
    const diarizer = {
        attributeSpeakers: jest.fn(
            async (datedTexts: DatedText[]): Promise<AttributedDatedText[]> =>
                datedTexts.map((datedText) => new AttributedDatedText(datedText, 'therapist', 1)),
        ),
    };
    const enrollment = {
        findVoiceReference: jest.fn(
            async (): Promise<TherapistVoiceReference> =>
                new TherapistVoiceReference(
                    'therapist-uuid-7',
                    new Biocode([0.5, 0.5, 0.5, 0.5], 1, dayjs.utc()),
                    [[1, 0], [0, 1]],
                ),
        ),
    };

    return {
        enrollment,
        diarizer,
        diarizerFactory: { create: jest.fn(async () => diarizer as unknown as EncounterDiarizer) },
    };
};

const makeEncounterRepositoryFake = (): EncounterRepository =>
    ({
        findLatest: jest.fn().mockResolvedValue(null),
        findTranscriptionOf: jest.fn().mockResolvedValue(null),
        recordTranscription: jest.fn(
            async (encryptedPath: string, speechTurns: SpeechTurn[], therapistId: string): Promise<Encounter> =>
                new Encounter({
                    uuid: 'enc-recorded',
                    encryptedAudioPaths: [encryptedPath],
                    therapistId,
                    totalDuration: Math.max(...speechTurns.map((speechTurn) => speechTurn.endTime)),
                }),
        ),
    }) as unknown as EncounterRepository;

const makeTherapistRepositoryFake = (therapist: object | null = makeTherapist()): TherapistRepository =>
    ({ findCurrent: jest.fn().mockResolvedValue(therapist) }) as unknown as TherapistRepository;

function makeState(
    factory: StreamTranscriberFactory,
    diarizeDeps?: DiarizeDeps,
    encounterRepository: EncounterRepository = makeEncounterRepositoryFake(),
    therapistRepository: TherapistRepository = makeTherapistRepositoryFake(),
): EncounterTranscribe {
    const enrollment = diarizeDeps?.enrollment ?? { findVoiceReference: jest.fn(async () => null) };
    const diarizerFactory = diarizeDeps?.diarizerFactory ?? { create: jest.fn() };

    return new EncounterTranscribe(
        factory,
        diarizerFactory as unknown as EncounterDiarizerFactory,
        enrollment as unknown as TherapistEnrollment,
        therapistRepository,
        mockLogger,
        encounterRepository,
    );
}

const makeTherapist = (biocode: number[] = [0.5, 0.5, 0.5, 0.5]) => ({
    uuid: 'therapist-uuid-7',
    getBiocode: () => biocode,
    getDefaultLanguageTag: () => 'fr',
    getUuid: () => 'therapist-uuid-7',
});

describe('EncounterTranscribe', () => {
    it('should default the dat path to the device fixtures directory', () => {
        const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory);

        expect(state.datPath$.get()).toContain('speech_thomas_16k.dat');
    });

    it('should transcribe the given encrypted path and expose speechTurns with elapsed time', async () => {
        const factory = new FakeFactory();
        const state = makeState(factory as unknown as StreamTranscriberFactory);

        await state.run('/fixtures/session.dat');

        expect(factory.create).toHaveBeenCalledTimes(1);
        expect(factory.transcriber.transcribe).toHaveBeenCalledWith('/fixtures/session.dat', 'fr');

        const snapshot = state.state$.get();
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.error).toBeNull();
        expect(snapshot.elapsedMs).not.toBeNull();
        expect(snapshot.elapsedMs as number).toBeGreaterThanOrEqual(0);
        expect(snapshot.speechTurns).toHaveLength(1);
        expect(snapshot.speechTurns[0].text).toBe('transcribed:/fixtures/session.dat');
        expect(snapshot.speechTurns[0].speakerConfidence).toBeNull();
        expect(snapshot.timings).not.toBeNull();
        expect(snapshot.timings?.getTotalMs()).toBe(0);
        expect(snapshot.diarized).toBe(false);
    });

    it('should record the transcription against the enrolled therapist and expose the encounter uuid', async () => {
        const encounterRepository = makeEncounterRepositoryFake();
        const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, undefined, encounterRepository);

        await state.run('/fixtures/session.dat');

        expect(encounterRepository.recordTranscription).toHaveBeenCalledWith(
            '/fixtures/session.dat',
            expect.arrayContaining([expect.objectContaining({ endTime: 1200 })]),
            'therapist-uuid-7',
            Asr.MODEL_NAME,
            Asr.MODEL_VERSION,
        );
        expect(state.encounterUuid$.get()).toBe('enc-recorded');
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
        it('assigns the last transcription speechTurns against the enrolled therapist biocode', async () => {
            const deps = makeDiarizeDeps();
            const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, deps);

            await state.run('/fixtures/session.dat');
            await state.diarizeLast();

            const snapshot = state.state$.get();
            expect(deps.enrollment.findVoiceReference).toHaveBeenCalledTimes(1);
            expect(deps.diarizer.attributeSpeakers).toHaveBeenCalledTimes(1);
            const [datedTexts, path, reference] = jest.mocked(deps.diarizer.attributeSpeakers).mock.calls[0];
            expect(path).toBe('/fixtures/session.dat');
            expect(reference).toBeInstanceOf(TherapistVoiceReference);
            expect((reference as TherapistVoiceReference).biocode.projectedVector).toEqual([0.5, 0.5, 0.5, 0.5]);
            expect((reference as TherapistVoiceReference).projectionMatrix).toEqual([[1, 0], [0, 1]]);
            expect(datedTexts[0].startMs).toBe(0);
            expect(datedTexts[0].endMs).toBe(1200);
            expect(datedTexts[0].text).toBe('transcribed:/fixtures/session.dat');
            expect(snapshot.speechTurns[0].speakerLabel).toBe('therapist');
            expect(snapshot.speechTurns[0].speakerConfidence).toBe(1);
            expect(snapshot.diarized).toBe(true);
            expect(snapshot.error).toBeNull();
        });

        it('restores the last persisted transcription when the in-memory state is empty', async () => {
            const deps = makeDiarizeDeps();
            const encounterRepository = makeEncounterRepositoryFake();
            const encounter = new Encounter({ uuid: 'enc-9', encryptedAudioPaths: ['/fixtures/restored.dat'] });
            const transcription = new Transcription({
                encounterId: 'enc-9',
                modelName: Asr.MODEL_NAME,
                modelVersion: Asr.MODEL_VERSION,
                speechTurns: [new SpeechTurn('turn-9', 500, 2500, 'restored turn', 'unassigned', 1)],
            });
            jest.mocked(encounterRepository.findLatest).mockResolvedValue(encounter);
            jest.mocked(encounterRepository.findTranscriptionOf).mockResolvedValue(transcription);
            const state = makeState(new FakeFactory() as unknown as StreamTranscriberFactory, deps, encounterRepository);

            await state.diarizeLast();

            expect(deps.diarizer.attributeSpeakers).toHaveBeenCalledTimes(1);
            const [datedTexts, path] = jest.mocked(deps.diarizer.attributeSpeakers).mock.calls[0];
            expect(datedTexts[0].text).toBe('restored turn');
            expect(datedTexts[0].startMs).toBe(500);
            expect(datedTexts[0].endMs).toBe(2500);
            expect(path).toBe('/fixtures/restored.dat');
            expect(state.encounterUuid$.get()).toBe('enc-recorded');
            expect(state.state$.get().diarized).toBe(true);
            expect(encounterRepository.recordTranscription).toHaveBeenCalledWith(
                '/fixtures/restored.dat',
                expect.arrayContaining([expect.objectContaining({ speakerLabel: 'therapist', speakerConfidence: 1 })]),
                'therapist-uuid-7',
                Asr.MODEL_NAME,
                Asr.MODEL_VERSION,
            );
        });

        it('skips diarization silently and surfaces the missing therapist on persist', async () => {
            const state = makeState(
                new FakeFactory() as unknown as StreamTranscriberFactory,
                undefined,
                makeEncounterRepositoryFake(),
                makeTherapistRepositoryFake(null),
            );

            await state.run('/fixtures/session.dat');
            expect(state.state$.get().error).toContain('No active therapist');

            await state.diarizeLast();

            expect(state.state$.get().diarized).toBe(false);
            expect(state.state$.get().error).toBeNull();
        });

        it('surfaces diarization failures without losing the speechTurns', async () => {
            const deps = makeDiarizeDeps();
            deps.enrollment.findVoiceReference.mockRejectedValueOnce(new Error('master key locked'));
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

            expect(deps.diarizer.attributeSpeakers).not.toHaveBeenCalled();
            expect(deps.enrollment.findVoiceReference).not.toHaveBeenCalled();
        });
    });
});
