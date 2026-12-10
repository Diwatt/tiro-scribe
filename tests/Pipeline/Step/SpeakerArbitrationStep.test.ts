import { Encounter } from '@/Entity/Encounter';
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

    it('reports the persisted arbitration from the stored turns', async () => {
        const repository = {
            findOne: jest.fn().mockResolvedValue(new Encounter({ uuid: 'enc-1' })),
            findTranscription: jest.fn().mockResolvedValue({ hasSpeakerArbitration: () => true }),
        };

        expect(await stepOf(repository).hasPersistedOutput('enc-1')).toBe(true);
    });
});
