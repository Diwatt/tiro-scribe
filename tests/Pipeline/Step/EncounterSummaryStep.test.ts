import type { AppLogger } from '@/Core/AppLogger';
import { Encounter } from '@/Entity/Encounter';
import { EncounterSummary } from '@/Entity/EncounterSummary';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SummaryBlock } from '@/Entity/SummaryBlock';
import { SummaryFact } from '@/Entity/SummaryFact';
import { Transcription } from '@/Entity/Transcription';
import { LlmJsonReplyReader, LlmRunner } from '@/InferenceModel';
import type { ModelConfigResolver } from '@/InferenceModel';
import { ReservedModels } from '@/Pipeline/ModelLoading/Value/ReservedModels';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterSummaryComposer } from '@/Pipeline/Summary/EncounterSummaryComposer';
import { EncounterSummaryPlanner } from '@/Pipeline/Summary/EncounterSummaryPlanner';
import { EncounterSummaryPrompt } from '@/Pipeline/Summary/EncounterSummaryPrompt';
import { EncounterSummaryReplyParser } from '@/Pipeline/Summary/EncounterSummaryReplyParser';
import { SummaryFactResolver } from '@/Pipeline/Summary/SummaryFactResolver';
import { SummaryReplyPayloadReader } from '@/Pipeline/Summary/SummaryReplyPayloadReader';
import { EncounterSummaryStep } from '@/Pipeline/Step/EncounterSummaryStep';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';

const TARGET = new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEncounter = (): Encounter => new Encounter({ uuid: 'encounter-1' });

const makeTranscription = (turns: readonly SpeechTurn[]): Transcription =>
    new Transcription({ encounterId: 'encounter-1', speechTurns: [...turns] });

const turnOf = (id: string, startTime: number, endTime: number, speaker: string, text: string): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, text, speaker, 0.9);

const TWO_TURNS = (): SpeechTurn[] => [
    turnOf('turn-a', 0, 1_200, SpeechTurn.THERAPIST_SPEAKER_LABEL, 'comment ça va ?'),
    turnOf('turn-b', 1_200, 3_400, 'patient', 'je dors mal'),
];

/** Scripted runner: every call pops the next reply and streams it through
 * onToken, the way the native runner does. */
class FakeLlmRunner {
    public readonly calls: Array<{ system: string; user: string }> = [];
    private readonly replies: string[];

    public constructor(replies: readonly string[]) {
        this.replies = [...replies];
    }

    public generatePrompt = (system: string, user: string, _config: unknown, onToken?: (token: string) => void): unknown => {
        this.calls.push({ system, user });
        const reply = this.replies.length > 1 ? (this.replies.shift() as string) : (this.replies[0] ?? '');
        onToken?.(reply);

        return {
            durationMs: 1,
            numTokens: 1,
            prefill: { durationMs: 1, numTokens: 10, tokensPerSecond: 1 },
            tokensPerSecond: 1,
        };
    };
}

class FakeRepository {
    public encounter: Encounter | null = makeEncounter();
    public transcription: Transcription | null = makeTranscription(TWO_TURNS());
    public summary: EncounterSummary | null = null;
    public readonly findOne = jest.fn(async (): Promise<Encounter | null> => this.encounter);
    public readonly findTranscription = jest.fn(async (): Promise<Transcription | null> => this.transcription);
    public readonly findEncounterSummary = jest.fn(async (): Promise<EncounterSummary | null> => this.summary);
    public readonly persistSummaryBlock = jest.fn(
        async (_encounterId: string, block: SummaryBlock): Promise<void> => {
            if (this.summary === null) {
                this.summary = new EncounterSummary({ encounterId: 'encounter-1' });
            }
            this.summary.setBlock(block);
        },
    );
    public readonly completeEncounterSummary = jest.fn(async (): Promise<void> => {});
    public readonly deleteEncounterSummary = jest.fn(async (): Promise<void> => {
        this.summary = null;
    });
}

const makeResolver = (isInstalled: boolean): ModelConfigResolver =>
    ({
        findInstalled: jest.fn(async () => (isInstalled ? { capability: 'llm', id: 'gemma-4-e2b', version: '8da4w' } : null)),
        isInstalled: jest.fn(async () => isInstalled),
    }) as unknown as ModelConfigResolver;

const makeModels = (runner: FakeLlmRunner): ReservedModels =>
    ReservedModels.create(new Map([[LlmRunner.CAPABILITY, { getRunner: (): FakeLlmRunner => runner }]]));

const makeStep = (
    repository: FakeRepository,
    resolver: ModelConfigResolver,
    logger: AppLogger = makeLogger(),
): EncounterSummaryStep => {
    const composer = new EncounterSummaryComposer();

    return new EncounterSummaryStep(
        new EncounterSummaryPlanner(),
        new EncounterSummaryPrompt(),
        new EncounterSummaryReplyParser(
            new SummaryReplyPayloadReader(new LlmJsonReplyReader()),
            new SummaryFactResolver(),
            composer,
        ),
        composer,
        repository as unknown as EncounterRepository,
        resolver,
        logger,
    );
};

describe(EncounterSummaryStep, () => {
    const VALID_BLOCK = '{"themes":["sommeil"],"facts":["Le patient dort mal [2]"]}';

    it('reads no cursor without a summary', async () => {
        expect(await makeStep(new FakeRepository(), makeResolver(true)).getPersistedCursorOf(makeEncounter())).toBe(0);
    });

    it('reads the block count as the cursor', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 1_000, [], []));
        repository.summary.setBlock(new SummaryBlock(1, 1_000, 2_000, [], []));

        expect(await makeStep(repository, makeResolver(true)).getPersistedCursorOf(makeEncounter())).toBe(2);
    });

    it('counts the reduce in the cursor once the summary is complete', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 1_000, [], []));
        repository.summary.markComplete([], []);

        expect(await makeStep(repository, makeResolver(true)).getPersistedCursorOf(makeEncounter())).toBe(2);
        expect(await makeStep(repository, makeResolver(true)).hasPersistedOutput('encounter-1')).toBe(true);
    });

    it('has no persisted output while the reduce is missing', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 1_000, [], []));

        expect(await makeStep(repository, makeResolver(true)).hasPersistedOutput('encounter-1')).toBe(false);
    });

    it('is not ready without a transcription', async () => {
        const repository = new FakeRepository();
        repository.transcription = null;

        expect(await makeStep(repository, makeResolver(true)).isJobReady('encounter-1', 0)).toBe(false);
    });

    it('is not ready without the llm model', async () => {
        expect(await makeStep(new FakeRepository(), makeResolver(false)).isJobReady('encounter-1', 0)).toBe(false);
    });

    it('is not ready past the last job', async () => {
        expect(await makeStep(new FakeRepository(), makeResolver(true)).isJobReady('encounter-1', 2)).toBe(false);
    });

    it('is ready for the block and the reduce jobs', async () => {
        const step = makeStep(new FakeRepository(), makeResolver(true));

        expect(await step.isJobReady('encounter-1', 0)).toBe(true);
        expect(await step.isJobReady('encounter-1', 1)).toBe(true);
    });

    it('summarizes one block and persists it with resolved facts', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner([VALID_BLOCK]);

        const cursor = await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(cursor).toBe(1);
        expect(repository.persistSummaryBlock).toHaveBeenCalledTimes(1);
        const [encounterId, block, modelName, modelVersion, promptVersion] = repository.persistSummaryBlock.mock.calls[0] as unknown as [
            string,
            SummaryBlock,
            string,
            string,
            string,
        ];
        expect(encounterId).toBe('encounter-1');
        expect(block.themes).toEqual(['sommeil']);
        expect(block.facts[0].turnId).toBe('turn-b');
        expect(block.facts[0].startTime).toBe(1_200);
        expect(modelName).toBe('gemma-4-e2b');
        expect(modelVersion).toBe('8da4w');
        expect(promptVersion).toBe(EncounterSummaryPrompt.VERSION);
    });

    it('sends the system contract and the numbered block to the model', async () => {
        const runner = new FakeLlmRunner([VALID_BLOCK]);

        await makeStep(new FakeRepository(), makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(runner.calls[0].system).toBe(new EncounterSummaryPrompt().getSystemSummaryPrompt('fr'));
        expect(runner.calls[0].system).toContain('Write every theme and fact in French.');
        expect(runner.calls[0].user).toContain('[1] T: comment ça va ?');
        expect(runner.calls[0].user).toContain('[2] P: je dors mal');
        expect(runner.calls[0].user).not.toContain('turn-a');
    });

    it('writes the summary in the encounter language', async () => {
        const repository = new FakeRepository();
        repository.encounter = new Encounter({ uuid: 'encounter-1', languageTag: 'en' });
        const runner = new FakeLlmRunner([VALID_BLOCK]);

        await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(runner.calls[0].system).toContain('- Write every theme and fact in English.');
    });

    it('falls back to the transcript language for an unknown tag', async () => {
        const repository = new FakeRepository();
        repository.encounter = new Encounter({ uuid: 'encounter-1', languageTag: 'xx' });
        const runner = new FakeLlmRunner([VALID_BLOCK]);

        await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(runner.calls[0].system).toContain(
            '- Write every theme and fact in the same language as the transcript.',
        );
    });

    it('counts the rejected facts in the block log', async () => {
        const repository = new FakeRepository();
        const logger = makeLogger();
        const runner = new FakeLlmRunner(['{"themes":[],"facts":["P [1]","Le patient dort mal. [2]"]}']);

        await makeStep(repository, makeResolver(true), logger).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        const block = repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock;
        expect(block.facts).toHaveLength(1);
        expect(logger.debug).toHaveBeenCalledWith(
            '[EncounterSummaryStep] block summarized',
            expect.objectContaining({ nbFacts: 1, nbRejectedFacts: 1 }),
        );
    });

    it('retries once on a malformed reply', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner(['pas du json', VALID_BLOCK]);
        const logger = makeLogger();

        const cursor = await makeStep(repository, makeResolver(true), logger).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(cursor).toBe(1);
        expect(runner.calls).toHaveLength(2);
        expect((repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock).facts).toHaveLength(1);
        expect(logger.warn).toHaveBeenCalled();
    });

    it('persists an empty block rather than failing the encounter', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner(['pas du json']);
        const logger = makeLogger();

        const cursor = await makeStep(repository, makeResolver(true), logger).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(cursor).toBe(1);
        expect(runner.calls).toHaveLength(2);
        const block = repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock;
        expect(block.themes).toEqual([]);
        expect(block.facts).toEqual([]);
        // one warning per failed attempt, then the empty-block one
        expect(logger.warn).toHaveBeenCalledTimes(EncounterSummaryStep.MAX_ATTEMPTS + 1);
    });

    it('merges the themes and assembles the facts at the reduce job', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(
            new SummaryBlock(0, 0, 3_400, ['sommeil'], [new SummaryFact('je dors mal', 'turn-b', 1_200, 3_400, 'patient')]),
        );
        const step = makeStep(repository, makeResolver(true));
        const runner = new FakeLlmRunner(['{"themes":["sommeil","famille"]}']);

        const cursor = await step.runJob('encounter-1', 1, TARGET, makeModels(runner), new AbortController().signal);

        expect(cursor).toBe(2);
        expect(repository.completeEncounterSummary).toHaveBeenCalledTimes(1);
        const [, themes, facts] = repository.completeEncounterSummary.mock.calls[0] as unknown as [
            string,
            string[],
            SummaryFact[],
        ];
        expect(themes).toEqual(['sommeil', 'famille']);
        expect(facts.map((fact) => fact.turnId)).toEqual(['turn-b']);
    });

    it('falls back to the deterministic theme merge when the reduce does not parse', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 3_400, ['sommeil', 'famille'], []));
        const runner = new FakeLlmRunner(['pas du json']);

        await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            1,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        const [, themes] = repository.completeEncounterSummary.mock.calls[0] as unknown as [string, string[]];
        expect(themes).toEqual(['sommeil', 'famille']);
    });

    it('falls back to the deterministic merge when the reduce concatenates the themes', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 3_400, ['sommeil', 'famille'], []));
        const logger = makeLogger();
        const runner = new FakeLlmRunner([
            '{"themes":["sommeil famille travail enfance adolescence hypersensibilité solitude relations émotions jugement épreuves construction bien-être soi expériences"]}',
        ]);

        await makeStep(repository, makeResolver(true), logger).runJob(
            'encounter-1',
            1,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        const [, themes] = repository.completeEncounterSummary.mock.calls[0] as unknown as [string, string[]];
        expect(themes).toEqual(['sommeil', 'famille']);
        expect(logger.warn).toHaveBeenCalledWith(
            '[EncounterSummaryStep] reduce reply rejected',
            expect.objectContaining({ reason: 'theme too long' }),
        );
    });

    it('persists nothing when the job is aborted', async () => {
        const repository = new FakeRepository();
        const controller = new AbortController();
        controller.abort();

        const cursor = await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(new FakeLlmRunner([VALID_BLOCK])),
            controller.signal,
        );

        expect(cursor).toBe(0);
        expect(repository.persistSummaryBlock).not.toHaveBeenCalled();
    });

    it('is not ready on an empty transcript', async () => {
        const repository = new FakeRepository();
        repository.transcription = makeTranscription([]);

        expect(await makeStep(repository, makeResolver(true)).isJobReady('encounter-1', 0)).toBe(false);
    });

    it('does nothing on an empty transcript', async () => {
        const repository = new FakeRepository();
        repository.transcription = makeTranscription([]);

        expect(
            await makeStep(repository, makeResolver(true)).runJob(
                'encounter-1',
                0,
                TARGET,
                makeModels(new FakeLlmRunner([VALID_BLOCK])),
                new AbortController().signal,
            ),
        ).toBe(0);
        expect(repository.completeEncounterSummary).not.toHaveBeenCalled();
    });

    it('returns the cursor when the transcription vanished', async () => {
        const repository = new FakeRepository();
        repository.transcription = null;

        expect(
            await makeStep(repository, makeResolver(true)).runJob(
                'encounter-1',
                0,
                TARGET,
                makeModels(new FakeLlmRunner([VALID_BLOCK])),
                new AbortController().signal,
            ),
        ).toBe(0);
    });

    it('returns the cursor past the last job', async () => {
        const repository = new FakeRepository();

        expect(
            await makeStep(repository, makeResolver(true)).runJob(
                'encounter-1',
                9,
                TARGET,
                makeModels(new FakeLlmRunner([VALID_BLOCK])),
                new AbortController().signal,
            ),
        ).toBe(9);
    });

    it('clears the summary on an invalidation', async () => {
        const repository = new FakeRepository();

        await makeStep(repository, makeResolver(true)).clearOutput('encounter-1');

        expect(repository.deleteEncounterSummary).toHaveBeenCalledWith('encounter-1');
    });

    it('releases nothing between jobs', async () => {
        await expect(makeStep(new FakeRepository(), makeResolver(true)).releaseResources()).resolves.toBeUndefined();
    });
});
