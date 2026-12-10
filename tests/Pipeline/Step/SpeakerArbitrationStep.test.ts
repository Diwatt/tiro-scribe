import { SpeechTurn } from '@/Entity/SpeechTurn';
import { MeasuredSpeechEvidence } from '@/Entity/MeasuredSpeechEvidence';
import { Encounter } from '@/Entity/Encounter';
import {
    LlmArbitrationMotive,
    LlmArbitrationRequest,
    LlmArbitrationTurn,
    SpeakerArbitrationConsensus,
} from '@/Pipeline';
import { ReservedModels } from '@/Pipeline/ModelLoading/Value/ReservedModels';
import { SpeakerArbitrationStep } from '@/Pipeline/Step/SpeakerArbitrationStep';

const stepOf = (repository: unknown, isModelDownloaded = true): SpeakerArbitrationStep =>
    new SpeakerArbitrationStep(
        repository as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        { isInstalled: jest.fn().mockResolvedValue(isModelDownloaded) } as never,
        { debug: jest.fn() } as never,
    );

describe('SpeakerArbitrationStep', () => {
    it('declares the arbitration step after the speaker attribution', () => {
        const step = stepOf({});

        expect(step.key).toBe('speaker-arbitration');
        expect(step.dependsOn).toEqual(['speaker-attribution']);
        expect(step.requirements.capabilities).toEqual(['llm']);
        expect(step.modelVersion).toContain('speaker-arbitration@');
    });

    it('is ready at cursor zero once the transcription and the LLM exist', async () => {
        const repository = { existsTranscription: jest.fn().mockResolvedValue(true) };

        const step = stepOf(repository);

        expect(await step.isJobReady('enc-1', 0)).toBe(true);
        expect(await step.isJobReady('enc-1', 1)).toBe(false);
    });

    it('completes without a job when the diarized transcript is missing', async () => {
        const repository = { existsTranscription: jest.fn().mockResolvedValue(false) };

        expect(await stepOf(repository).isJobReady('enc-1', 0)).toBe(false);
    });

    it('completes without a job when the LLM is not installed', async () => {
        const repository = { existsTranscription: jest.fn().mockResolvedValue(true) };

        expect(await stepOf(repository, false).isJobReady('enc-1', 0)).toBe(false);
    });

    it('persists nothing when aborted before the first turn', async () => {
        const repository = { findOne: jest.fn() };
        const signal = new AbortController();
        signal.abort();

        const cursor = await stepOf(repository).runJob('enc-1', 0, {} as never, {} as never, signal.signal);

        expect(cursor).toBe(0);
        expect(repository.findOne).not.toHaveBeenCalled();
    });

    it('completes without arbitrating when the diarized transcript vanished', async () => {
        const repository = {
            findOne: jest.fn().mockResolvedValue(new Encounter({ uuid: 'enc-1' })),
            findTranscription: jest.fn().mockResolvedValue(null),
        };

        const cursor = await stepOf(repository).runJob('enc-1', 0, {} as never, {} as never, new AbortController().signal);

        expect(cursor).toBe(0);
    });

    it('applies an accepted split as two turns that keep the exact text', async () => {
        const turn = new SpeechTurn(
            't1',
            0,
            1_000,
            'Bonjour comment allez-vous',
            'patient',
            0.9,
            'fr',
            0.5,
            0,
            new MeasuredSpeechEvidence(0.5, 0.8, 0.1),
        );
        const applied: (readonly SpeechTurn[])[] = [];
        const repository = {
            findOne: jest.fn().mockResolvedValue(new Encounter({ uuid: 'enc-1' })),
            findTranscription: jest.fn().mockResolvedValue({ getSpeechTurns: () => [turn] }),
            applySpeakerArbitration: jest.fn(async (_encounter: Encounter, turns: readonly SpeechTurn[]) => {
                applied.push(turns);
            }),
        };
        const request = new LlmArbitrationRequest(
            [new LlmArbitrationTurn(turn, LlmArbitrationMotive.MixedVoices)],
            null,
            'fr',
        );
        const step = new SpeakerArbitrationStep(
            repository as never,
            { collate: async () => null } as never,
            { build: () => [request] } as never,
            { render: () => 'prompt' } as never,
            new SpeakerArbitrationConsensus(),
            { isInstalled: async () => true } as never,
            { debug: jest.fn() } as never,
        );
        const runner = {
            generateChat: (_message: string, _config: unknown, onToken: (token: string) => void) => {
                onToken(
                    '{"splits":[{"turnId":1,"splitBeforeWord":2,"firstSpeaker":"therapist","secondSpeaker":"patient"}]}',
                );
            },
        };
        const models = ReservedModels.create(new Map([['llm', { getRunner: () => runner }]]));

        await step.runJob('enc-1', 0, {} as never, models, new AbortController().signal);

        expect(applied).toHaveLength(1);
        expect(applied[0]).toHaveLength(2);
        expect(applied[0][0].text + applied[0][1].text).toBe('Bonjour comment allez-vous');
        expect(applied[0].map((half) => half.speakerLabel)).toEqual(['therapist', 'patient']);
    });

    it('reports the persisted arbitration from the stored turns', async () => {
        const repository = {
            findOne: jest.fn().mockResolvedValue(new Encounter({ uuid: 'enc-1' })),
            findTranscription: jest.fn().mockResolvedValue({ hasSpeakerArbitration: () => true }),
        };

        expect(await stepOf(repository).hasPersistedOutput('enc-1')).toBe(true);
    });
});
