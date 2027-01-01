import type { AppLogger } from '@/Core/AppLogger';
import { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { EncounterSummary } from '@/Entity/EncounterSummary';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { StepKey } from '@/Entity/Value/StepKey';
import { SummaryBlock } from '@/Entity/Value/SummaryBlock';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { LlmRunner } from '@/InferenceModel';
import type { ModelConfigResolver } from '@/InferenceModel';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { LlmProbe, LlmProbePhase } from '@/Pipeline/ModelLoading/LlmProbe';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import { EncounterSummaryPlanner } from '@/Pipeline/Summary/EncounterSummaryPlanner';
import { PseudonymProposalWriter } from '@/Pipeline/Summary/PseudonymProposalWriter';
import { SpeakerLineAssembler } from '@/Pipeline/Summary/SpeakerLineAssembler';
import { PromptLanguage } from '@/Pipeline/PromptLanguage';
import { EncounterSummaryPrompt } from '@/Pipeline/Summary/EncounterSummaryPrompt';
import { EncounterSummaryStep } from '@/Pipeline/Step/EncounterSummaryStep';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import type { PseudonymSuggester } from '@/Pipeline/Naming/PseudonymSuggester';

const TARGET = new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEncounter = (): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', patientId: 'patient-1' });

const makeTranscription = (turns: readonly SpeechTurn[]): Transcription =>
    new Transcription({ encounterId: 'encounter-1', speechTurns: [...turns] });

const turnOf = (id: string, startTime: number, endTime: number, speaker: string, text: string): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, text, 0.9, new SpeakerAttribution(speaker));

const TWO_TURNS = (): SpeechTurn[] => [
    turnOf('turn-a', 0, 1_200, SpeechTurn.THERAPIST_SPEAKER_LABEL, 'comment ça va ?'),
    turnOf('turn-b', 1_200, 3_400, 'patient', 'je dors mal'),
];

/** Scripted runner: every call pops the next reply and streams it through
 * onToken, the way the native runner does. */
class FakeLlmRunner {
    public readonly calls: Array<{ system: string; user: string; config: unknown }> = [];
    public readonly stop = jest.fn();
    public numTokens = 1;
    private readonly gate: Promise<void> | null;
    private readonly replies: string[];

    public constructor(replies: readonly string[], gate: Promise<void> | null = null) {
        this.replies = [...replies];
        this.gate = gate;
    }

    public generatePrompt = async (
        system: string,
        user: string,
        config: unknown,
        onToken?: (token: string) => void,
    ): Promise<{
        durationMs: number;
        numTokens: number;
        prefill: { durationMs: number; numTokens: number; tokensPerSecond: number };
        tokensPerSecond: number;
    }> => {
        this.calls.push({ system, user, config });
        if (this.gate !== null) {
            await this.gate;
        }
        const reply = this.replies.length > 1 ? (this.replies.shift() as string) : (this.replies[0] ?? '');
        onToken?.(reply);

        return {
            durationMs: 1,
            numTokens: this.numTokens,
            prefill: { durationMs: 1, numTokens: 10, tokensPerSecond: 1 },
            tokensPerSecond: 1,
        };
    };
}

function makeGate(): { gate: Promise<void>; release: () => void } {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });

    return { gate, release };
}

async function waitForFirstCall(runner: FakeLlmRunner): Promise<void> {
    while (runner.calls.length === 0) {
        await Promise.resolve();
    }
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
    public readonly completeEncounterSummary = jest.fn(
        async (_encounterId: string, text: string): Promise<void> => {
            if (this.summary === null) {
                this.summary = new EncounterSummary({ encounterId: 'encounter-1' });
            }
            this.summary.markComplete(text);
        },
    );
    public readonly persistSummaryPseudonymProposals = jest.fn(async (_encounterId: string, proposals: readonly string[]): Promise<void> => {
        this.summary?.setPseudonymProposals(proposals);
    });
    public readonly deleteEncounterSummary = jest.fn(async (): Promise<void> => {
        this.summary = null;
    });
}

class FakePatientRepository {
    public patient: Patient | null = new Patient({ uuid: 'patient-1', isConfirmed: false });
    public readonly findOne = jest.fn(
        async ({ uuid }: { uuid: string }): Promise<Patient | null> =>
            this.patient?.getUuid() === uuid ? this.patient : null,
    );
}

class FakePseudonymSuggester {
    public readonly calls: Array<{ summaryText: string; languageTag: string; signal?: AbortSignal }> = [];
    public proposals: readonly string[] = ['The open door', 'The long winter', 'The quiet shore'];
    public readonly suggestOnRunner = jest.fn(
        async (
            _runner: unknown,
            summaryText: string,
            languageTag: string,
            signal?: AbortSignal,
        ): Promise<readonly string[]> => {
            this.calls.push({ summaryText, languageTag, signal });

            return signal?.aborted === true ? [] : this.proposals;
        },
    );
}

const makeResolver = (isInstalled: boolean): ModelConfigResolver =>
    ({
        findInstalled: jest.fn(async () => (isInstalled ? { capability: 'llm', id: 'gemma-4-e2b', version: '8da4w' } : null)),
        isInstalled: jest.fn(async () => isInstalled),
    }) as unknown as ModelConfigResolver;

const makeModels = (runner: FakeLlmRunner): ReservedModelCollection =>
    ReservedModelCollection.create(new Map([[LlmRunner.CAPABILITY, { getRunner: (): FakeLlmRunner => runner }]]));

const makeStep = (
    repository: FakeRepository,
    resolver: ModelConfigResolver,
    logger: AppLogger = makeLogger(),
    suggester: FakePseudonymSuggester = new FakePseudonymSuggester(),
    patients: FakePatientRepository = new FakePatientRepository(),
): EncounterSummaryStep =>
    new EncounterSummaryStep(
        new EncounterSummaryPlanner(new SpeakerLineAssembler()),
        new EncounterSummaryPrompt(new PromptLanguage()),
        repository as unknown as EncounterRepository,
        resolver,
        new PseudonymProposalWriter(
            repository as unknown as EncounterRepository,
            patients as unknown as PatientRepository,
            suggester as unknown as PseudonymSuggester,
            logger,
        ),
        new LlmProbe(logger),
        logger,
    );

const probePayloadsOf = (logger: AppLogger): Array<Record<string, unknown>> =>
    (logger.info as jest.Mock).mock.calls
        .map((call) => String(call[0]))
        .filter((line) => line.startsWith(LlmProbe.PREFIX))
        .map((line) => JSON.parse(line.slice(LlmProbe.PREFIX.length + 1)) as Record<string, unknown>);

describe(EncounterSummaryStep, () => {
    const VALID_REPLY = 'Le patient a parlé de son sommeil et de sa peur de l\'abandon.';

    it('is enabled when the therapist prepares the summary', () => {
        const therapist = new Therapist({ isSummaryPrepared: true });

        expect(makeStep(new FakeRepository(), makeResolver(true)).isEnabledFor(therapist)).toBe(true);
    });

    it('is disabled when the therapist asks for it on demand', () => {
        const therapist = new Therapist({ isSummaryPrepared: false });

        expect(makeStep(new FakeRepository(), makeResolver(true)).isEnabledFor(therapist)).toBe(false);
    });

    it('reads no cursor without a summary', async () => {
        expect(await makeStep(new FakeRepository(), makeResolver(true)).getPersistedCursor(makeEncounter())).toBe(0);
    });

    it('reads the block count as the cursor', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 1_000, 'premier'));
        repository.summary.setBlock(new SummaryBlock(1, 1_000, 2_000, 'second'));

        expect(await makeStep(repository, makeResolver(true)).getPersistedCursor(makeEncounter())).toBe(2);
    });

    it('counts the merge in the cursor once the summary is complete', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 1_000, 'premier'));
        repository.summary.markComplete('résumé');

        expect(await makeStep(repository, makeResolver(true)).getPersistedCursor(makeEncounter())).toBe(2);
        expect(await makeStep(repository, makeResolver(true)).hasPersistedOutput('encounter-1')).toBe(true);
    });

    it('has no persisted output while the merge is missing', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 1_000, 'premier'));

        expect(await makeStep(repository, makeResolver(true)).hasPersistedOutput('encounter-1')).toBe(false);
    });

    it('answers readiness from the local entry and never asks the network', async () => {
        const resolver = makeResolver(true);
        const step = makeStep(new FakeRepository(), resolver);

        expect(await step.isJobReady('encounter-1', 0)).toBe(true);
        expect(resolver.isInstalled as unknown as jest.Mock).not.toHaveBeenCalled();
        expect(resolver.findInstalled as unknown as jest.Mock).toHaveBeenCalledWith(LlmRunner.CAPABILITY);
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

    it('is ready for the block and the merge jobs', async () => {
        const step = makeStep(new FakeRepository(), makeResolver(true));

        expect(await step.isJobReady('encounter-1', 0)).toBe(true);
        expect(await step.isJobReady('encounter-1', 1)).toBe(true);
    });

    it('summarizes one block and persists its free text', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner([VALID_REPLY]);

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
        expect(block.text).toBe(VALID_REPLY);
        expect(modelName).toBe('gemma-4-e2b');
        expect(modelVersion).toBe('8da4w');
        expect(promptVersion).toBe(EncounterSummaryPrompt.VERSION);
    });

    it('persists the subject-name proposals drawn from a one-block summary through the reserved runner', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner([VALID_REPLY]);
        const suggester = new FakePseudonymSuggester();

        await makeStep(repository, makeResolver(true), makeLogger(), suggester).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(suggester.suggestOnRunner).toHaveBeenCalledTimes(1);
        expect(suggester.calls[0].summaryText).toBe(VALID_REPLY);
        expect(suggester.calls[0].languageTag).toBe('fr');
        expect(repository.persistSummaryPseudonymProposals).toHaveBeenCalledWith('encounter-1', suggester.proposals);
        expect(repository.summary?.getPseudonymProposals()).toEqual(suggester.proposals);
    });

    it('asks the subject-name proposals in the encounter language', async () => {
        const repository = new FakeRepository();
        repository.encounter = new Encounter({
            therapistId: 'therapist-1',
            uuid: 'encounter-1',
            patientId: 'patient-1',
            languageTag: 'en',
        });
        const suggester = new FakePseudonymSuggester();

        await makeStep(repository, makeResolver(true), makeLogger(), suggester).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(new FakeLlmRunner([VALID_REPLY])),
            new AbortController().signal,
        );

        expect(suggester.calls[0].languageTag).toBe('en');
    });

    it('persists the subject-name proposals drawn from the merged summary', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 3_400, 'Premier bloc.'));
        repository.summary.setBlock(new SummaryBlock(1, 3_400, 6_000, 'Second bloc.'));
        const runner = new FakeLlmRunner([VALID_REPLY]);
        const suggester = new FakePseudonymSuggester();

        await makeStep(repository, makeResolver(true), makeLogger(), suggester).runJob(
            'encounter-1',
            1,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(repository.persistSummaryPseudonymProposals).toHaveBeenCalledWith('encounter-1', suggester.proposals);
    });

    it('skips the subject-name proposals for a known subject', async () => {
        const repository = new FakeRepository();
        const patients = new FakePatientRepository();
        patients.patient = new Patient({ uuid: 'patient-1', isConfirmed: true });
        const logger = makeLogger();
        const suggester = new FakePseudonymSuggester();

        await makeStep(repository, makeResolver(true), logger, suggester, patients).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(new FakeLlmRunner([VALID_REPLY])),
            new AbortController().signal,
        );

        expect(suggester.suggestOnRunner).not.toHaveBeenCalled();
        expect(repository.persistSummaryPseudonymProposals).not.toHaveBeenCalled();
        expect(logger.debug).toHaveBeenCalledWith('[PseudonymProposalWriter] proposals skipped, known subject', {
            encounterUuid: 'encounter-1',
        });
    });

    it('skips the subject-name proposals for an encounter without a subject', async () => {
        const repository = new FakeRepository();
        repository.encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1' });
        const suggester = new FakePseudonymSuggester();

        await makeStep(repository, makeResolver(true), makeLogger(), suggester).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(new FakeLlmRunner([VALID_REPLY])),
            new AbortController().signal,
        );

        expect(suggester.suggestOnRunner).not.toHaveBeenCalled();
        expect(repository.persistSummaryPseudonymProposals).not.toHaveBeenCalled();
    });

    it('skips the subject-name proposals when the suggester returns none', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner([VALID_REPLY]);
        const suggester = new FakePseudonymSuggester();
        suggester.proposals = [];

        await makeStep(repository, makeResolver(true), makeLogger(), suggester).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(repository.persistSummaryPseudonymProposals).not.toHaveBeenCalled();
    });

    it('completes the summary from the map output on a one-block encounter', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner([VALID_REPLY]);

        const cursor = await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(cursor).toBe(1);
        expect(repository.completeEncounterSummary).toHaveBeenCalledWith('encounter-1', VALID_REPLY);
    });

    it('sends one merged line per speaker change to the summary model', async () => {
        const repository = new FakeRepository();
        repository.transcription = makeTranscription([
            turnOf('turn-a', 0, 1_000, 'patient', 'je dors mal'),
            turnOf('turn-b', 1_000, 2_000, 'patient', 'et je travaille trop'),
            turnOf('turn-c', 2_000, 3_000, SpeechTurn.THERAPIST_SPEAKER_LABEL, 'et la nuit ?'),
            turnOf('turn-d', 3_000, 4_000, 'patient', 'je me réveille'),
            turnOf('turn-e', 4_000, 5_000, 'patient', 'presque chaque nuit'),
        ]);
        const runner = new FakeLlmRunner([VALID_REPLY]);

        await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(runner.calls[0].user).toBe(
            'Speakers: T = therapist, P = patient.\n\nTranscript:\n' +
                'P: je dors mal et je travaille trop\n' +
                'T: et la nuit ?\n' +
                'P: je me réveille presque chaque nuit',
        );
    });

    it('sends the single-pass prose contract and the unlabeled block to the model', async () => {
        const runner = new FakeLlmRunner([VALID_REPLY]);

        await makeStep(new FakeRepository(), makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(runner.calls[0].system).toBe(new EncounterSummaryPrompt(new PromptLanguage()).getSystemSinglePassSummaryPrompt('fr'));
        expect(runner.calls[0].system).toContain('Summarize this therapy session excerpt in French.');
        expect(runner.calls[0].config).toEqual(expect.objectContaining({ maxNewTokens: 280 }));
        expect(runner.calls[0].user).toContain('T: comment ça va ?');
        expect(runner.calls[0].user).toContain('P: je dors mal');
        expect(runner.calls[0].user).not.toContain('turn-a');
        expect(runner.calls[0].user).not.toContain('[');
    });

    it('uses the prose map prompt and the 180-token cap on a multi-block encounter, then the prose merge at 280', async () => {
        const repository = new FakeRepository();
        const longText = 'a'.repeat(Math.floor(EncounterSummaryPlanner.CHAR_BUDGET / 2) + 10);
        repository.transcription = makeTranscription([
            turnOf('turn-a', 0, 1_000, SpeechTurn.THERAPIST_SPEAKER_LABEL, longText),
            turnOf('turn-b', 1_000, 2_000, 'patient', longText),
        ]);
        const runner = new FakeLlmRunner(['Résumé prose du bloc 0.', 'Résumé prose du bloc 1.', VALID_REPLY]);
        const logger = makeLogger();
        const step = makeStep(repository, makeResolver(true), logger);
        const models = makeModels(runner);

        expect(await step.runJob('encounter-1', 0, TARGET, models, new AbortController().signal)).toBe(1);
        expect(await step.runJob('encounter-1', 1, TARGET, models, new AbortController().signal)).toBe(2);
        expect(await step.runJob('encounter-1', 2, TARGET, models, new AbortController().signal)).toBe(3);

        expect(runner.calls).toHaveLength(3);
        expect(runner.calls[0].system).toBe(new EncounterSummaryPrompt(new PromptLanguage()).getSystemMapSummaryPrompt('fr'));
        expect(runner.calls[0].system).toContain(
            'Summarize this therapy session excerpt in French in one short paragraph (2 to 3 sentences, 40 to 60 words)',
        );
        expect(runner.calls[0].system).toContain('Always refer to the patient in the third person.');
        expect(runner.calls[0].system).not.toContain('Extract 5 to 7');
        expect(runner.calls[0].config).toEqual(expect.objectContaining({ maxNewTokens: 180 }));
        expect(runner.calls[1].config).toEqual(expect.objectContaining({ maxNewTokens: 180 }));
        expect(runner.calls[2].system).toBe(new EncounterSummaryPrompt(new PromptLanguage()).getSystemReducePrompt('fr'));
        expect(runner.calls[2].config).toEqual(expect.objectContaining({ maxNewTokens: 280 }));
        expect(runner.calls[2].user).toContain('[block 1] Résumé prose du bloc 0.');
        expect(runner.calls[2].user).toContain('[block 2] Résumé prose du bloc 1.');
        expect(repository.completeEncounterSummary).toHaveBeenCalledWith('encounter-1', VALID_REPLY);
        expect(probePayloadsOf(logger).map((payload) => payload.phase)).toEqual([
            LlmProbePhase.Map,
            LlmProbePhase.Map,
            LlmProbePhase.Reduce,
        ]);
    });

    it('emits the numeric [LlmProbe] line for a single-pass generation without any text', async () => {
        const repository = new FakeRepository();
        const logger = makeLogger();
        const runner = new FakeLlmRunner([VALID_REPLY]);

        await makeStep(repository, makeResolver(true), logger).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        const lines = (logger.info as jest.Mock).mock.calls.map((call) => String(call[0]));
        const probeLine = lines.find((line) => line.startsWith(LlmProbe.PREFIX)) ?? '';

        expect(JSON.parse(probeLine.slice(LlmProbe.PREFIX.length + 1))).toEqual({
            event: 'llm_generate',
            phase: LlmProbePhase.SinglePass,
            promptTokens: 10,
            outputTokens: 1,
            prefillMs: 1,
            decodeMs: 1,
            totalMs: 2,
            prefillTokPerSec: 10_000,
            decodeMsPerTok: 1,
            hitCeiling: false,
        });
        expect(probeLine).not.toContain('comment ça va');
        expect(probeLine).not.toContain('je dors mal');
        expect(probeLine).not.toContain(VALID_REPLY);
        expect(probeLine).not.toContain('Summarize');
    });

    it('flags the probe hitCeiling once the reply reaches the token cap', async () => {
        const repository = new FakeRepository();
        const logger = makeLogger();
        const runner = new FakeLlmRunner(['Le patient a parlé de son sommeil. Il dort mieux.']);
        runner.numTokens = EncounterSummaryStep.MAX_NEW_TOKENS;

        await makeStep(repository, makeResolver(true), logger).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(probePayloadsOf(logger)[0]).toMatchObject({
            event: 'llm_generate',
            phase: LlmProbePhase.SinglePass,
            outputTokens: EncounterSummaryStep.MAX_NEW_TOKENS,
            hitCeiling: true,
        });
    });

    it('stamps the prompt-v10 summary contract for invalidation without touching upstream steps', () => {
        const step = makeStep(new FakeRepository(), makeResolver(true));

        expect(EncounterSummaryStep.CONTRACT_VERSION).toBe('encounter-summary@2.4.0');
        expect(step.modelVersion).toBe('encounter-summary@2.4.0');
        expect(step.supersededVersions).toContain('encounter-summary@2.3.0');
        expect(step.supersededVersions).toContain('encounter-summary@2.2.0');
        expect(step.supersededVersions).toContain('encounter-summary@2.1.0');
        expect(step.supersededVersions).toContain('encounter-summary@2.0.0');
        expect(step.dependsOn).toEqual([StepKey.SpeakerAttribution, StepKey.Prosody]);
    });

    it('writes the summary in the encounter language', async () => {
        const repository = new FakeRepository();
        repository.encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', languageTag: 'en' });
        const runner = new FakeLlmRunner([VALID_REPLY]);

        await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(runner.calls[0].system).toContain('in English.');
    });

    it('falls back to the transcript language for an unknown tag', async () => {
        const repository = new FakeRepository();
        repository.encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', languageTag: 'xx' });
        const runner = new FakeLlmRunner([VALID_REPLY]);

        await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(runner.calls[0].system).toContain('in the same language as the text.');
    });

    it('retries once on an empty reply', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner(['', VALID_REPLY]);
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
        expect((repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock).text).toBe(VALID_REPLY);
        expect(logger.warn).toHaveBeenCalled();
    });

    it('keeps a reply that stopped naturally below the token ceiling untouched, even without a final period', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner(['Le patient a parlé de son sommeil sans conclure']);

        const cursor = await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(cursor).toBe(1);
        expect((repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock).text).toBe(
            'Le patient a parlé de son sommeil sans conclure',
        );
    });

    it('drops only the cut last sentence when the reply reaches the token ceiling', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner([
            'Le patient a parlé de son sommeil. Il a évoqué M. Dupont et ses souvenirs, etc. Et puis il a commencé à',
        ]);
        runner.numTokens = EncounterSummaryStep.MAX_NEW_TOKENS;

        await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect((repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock).text).toBe(
            'Le patient a parlé de son sommeil. Il a évoqué M. Dupont et ses souvenirs, etc.',
        );
    });

    it('retries when the ceiling-cut reply holds only one incomplete sentence', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner([
            'Le patient a parlé de',
            'Le patient a parlé de son sommeil. Et puis il a commencé à',
        ]);
        runner.numTokens = EncounterSummaryStep.MAX_NEW_TOKENS;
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
        expect((repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock).text).toBe(
            'Le patient a parlé de son sommeil.',
        );
        expect(logger.warn).toHaveBeenCalled();
    });

    it('keeps a complete two-paragraph reply untouched', async () => {
        const repository = new FakeRepository();
        const reply = 'Le patient a parlé de son sommeil.\n\nIl a abordé ses longues nuits et un cauchemar récent.';
        const runner = new FakeLlmRunner([reply]);

        await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect((repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock).text).toBe(reply);
    });

    it('persists an empty block rather than failing the encounter', async () => {
        const repository = new FakeRepository();
        const runner = new FakeLlmRunner(['   ']);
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
        expect((repository.persistSummaryBlock.mock.calls[0][1] as SummaryBlock).text).toBe('');
        // one warning per failed attempt, then the empty-block one
        expect(logger.warn).toHaveBeenCalledTimes(EncounterSummaryStep.MAX_ATTEMPTS + 1);
    });

    it('merges the block summaries at the merge job', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 3_400, 'Premier bloc.'));
        repository.summary.setBlock(new SummaryBlock(1, 3_400, 6_000, 'Second bloc.'));
        const runner = new FakeLlmRunner([VALID_REPLY]);

        const cursor = await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            1,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(cursor).toBe(2);
        expect(repository.completeEncounterSummary).toHaveBeenCalledWith('encounter-1', VALID_REPLY);
        expect(runner.calls[0].user).toContain('[block 1] Premier bloc.');
        expect(runner.calls[0].user).toContain('[block 2] Second bloc.');
    });

    it('falls back to the block texts when the merge stays empty', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 3_400, 'Premier bloc.'));
        repository.summary.setBlock(new SummaryBlock(1, 3_400, 6_000, ''));
        const logger = makeLogger();
        const runner = new FakeLlmRunner(['', '']);

        await makeStep(repository, makeResolver(true), logger).runJob(
            'encounter-1',
            1,
            TARGET,
            makeModels(runner),
            new AbortController().signal,
        );

        expect(repository.completeEncounterSummary).toHaveBeenCalledWith('encounter-1', 'Premier bloc.');
        expect(logger.warn).toHaveBeenCalledWith('[EncounterSummaryStep] reduce fell back to the block texts');
    });

    it('persists nothing when the job is aborted', async () => {
        const repository = new FakeRepository();
        const controller = new AbortController();
        controller.abort();

        const cursor = await makeStep(repository, makeResolver(true)).runJob(
            'encounter-1',
            0,
            TARGET,
            makeModels(new FakeLlmRunner([VALID_REPLY])),
            controller.signal,
        );

        expect(cursor).toBe(0);
        expect(repository.persistSummaryBlock).not.toHaveBeenCalled();
    });

    it('stops the runner and persists nothing when a block job is aborted mid-generation', async () => {
        const repository = new FakeRepository();
        const controller = new AbortController();
        const { gate, release } = makeGate();
        const runner = new FakeLlmRunner([VALID_REPLY], gate);
        const logger = makeLogger();
        const step = makeStep(repository, makeResolver(true), logger);
        const running = step.runJob('encounter-1', 0, TARGET, makeModels(runner), controller.signal);
        await waitForFirstCall(runner);
        controller.abort();
        release();

        const cursor = await running;

        expect(runner.stop).toHaveBeenCalledTimes(1);
        expect(cursor).toBe(0);
        expect(repository.persistSummaryBlock).not.toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalledWith('[EncounterSummaryStep] block reply empty', expect.anything());
    });

    it('stops the runner and persists nothing when the merge job is aborted mid-generation', async () => {
        const repository = new FakeRepository();
        repository.summary = new EncounterSummary({ encounterId: 'encounter-1' });
        repository.summary.setBlock(new SummaryBlock(0, 0, 3_400, 'Premier bloc.'));
        repository.summary.setBlock(new SummaryBlock(1, 3_400, 6_000, 'Second bloc.'));
        const controller = new AbortController();
        const { gate, release } = makeGate();
        const runner = new FakeLlmRunner([VALID_REPLY], gate);
        const step = makeStep(repository, makeResolver(true));
        const running = step.runJob('encounter-1', 1, TARGET, makeModels(runner), controller.signal);
        await waitForFirstCall(runner);
        controller.abort();
        release();

        const cursor = await running;

        expect(runner.stop).toHaveBeenCalledTimes(1);
        expect(cursor).toBe(1);
        expect(repository.completeEncounterSummary).not.toHaveBeenCalled();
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
                makeModels(new FakeLlmRunner([VALID_REPLY])),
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
                makeModels(new FakeLlmRunner([VALID_REPLY])),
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
                makeModels(new FakeLlmRunner([VALID_REPLY])),
                new AbortController().signal,
            ),
        ).toBe(9);
    });

    it('clears the summary on an invalidation', async () => {
        const repository = new FakeRepository();

        await makeStep(repository, makeResolver(true)).clearOutput('encounter-1');

        expect(repository.deleteEncounterSummary).toHaveBeenCalledWith('encounter-1');
    });

});
