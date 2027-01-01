import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { type LlmModel, LlmRunner, TextGenerationSettings } from '@/InferenceModel';
import { AnswerPrompt, ModelCache, StepDemand, SystemDeviceStateReader } from '@/Pipeline';
import { LlmProbe, LlmProbePhase } from '@/Pipeline/ModelLoading/LlmProbe';
import { AnswerParser } from './AnswerParser';
import type { AnswerSentence } from './Value/AnswerSentence';

/**
 * AnswerWriter - the on-device synthesis call: frees the room, reserves the
 * LLM beside the other models, writes the answer from the numbered sources and
 * hands the reply to the parser. An aborted signal stops the runner at once.
 */
export class AnswerWriter {
    public static readonly RESERVATION_OWNER = 'patient-synthesis';
    /** Two or three short sentences: the cap stays a loop guard, never a cutter,
     * and the sampling is the grounded one the summary measure settled on. */
    public static readonly SETTINGS = new TextGenerationSettings(200, 0.3, 0.95, 64);

    public constructor(
        private readonly modelCache: ModelCache,
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly prompt: AnswerPrompt,
        private readonly parser: AnswerParser,
        private readonly probe: LlmProbe,
        private readonly logger: AppLogger,
    ) {}

    public async write(
        texts: readonly string[],
        languageTag: string | null,
        signal: AbortSignal,
        onWriting: () => void,
    ): Promise<readonly AnswerSentence[]> {
        if (signal.aborted || texts.length === 0) {
            return [];
        }
        const requirements = AnswerWriter.createRequirements();
        await this.modelCache.freeExcept([LlmRunner.CAPABILITY]);
        const deviceState = await this.deviceStateReader.read();
        await this.modelCache.load(requirements, deviceState.memory);
        const models = this.modelCache.reserve(AnswerWriter.RESERVATION_OWNER, requirements.capabilities);
        try {
            if (signal.aborted) {
                return [];
            }
            onWriting();
            const runner = models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner();
            const reply = await this.generate(runner, texts, languageTag, signal);
            if (signal.aborted) {
                return [];
            }

            return this.parser.parse(reply);
        } finally {
            this.modelCache.releaseReservations(AnswerWriter.RESERVATION_OWNER);
            await this.modelCache.freeUnreserved();
        }
    }

    private static createRequirements(): StepDemand {
        return new StepDemand({
            capabilities: [LlmRunner.CAPABILITY],
            estimatedRamBytes: LlmRunner.ESTIMATED_RAM_BYTES,
            canUseAccelerator: false,
        });
    }

    private async generate(
        runner: LlmRunner,
        texts: readonly string[],
        languageTag: string | null,
        signal: AbortSignal,
    ): Promise<string> {
        const tokens: string[] = [];
        const stopOnAbort = (): void => {
            runner.stop();
        };
        signal.addEventListener('abort', stopOnAbort, { once: true });
        try {
            const stats = await runner.generatePrompt(
                this.prompt.getSystemPrompt(languageTag),
                this.prompt.formatUserPrompt(texts),
                AnswerWriter.SETTINGS.getConfig(),
                (token) => {
                    tokens.push(token);
                },
            );
            this.probe.logGeneration(LlmProbePhase.Synthesis, stats, AnswerWriter.SETTINGS.maxNewTokens);
            this.logger.debug('[AnswerWriter] llm call', {
                nbSources: texts.length,
                outputTokens: stats.numTokens,
                prefillMs: stats.prefill.durationMs,
                decodeMs: stats.durationMs,
            });
        } finally {
            signal.removeEventListener('abort', stopOnAbort);
        }

        return tokens.join('').trim();
    }
}

Container.register(
    AnswerWriter,
    () =>
        new AnswerWriter(
            Container.get(ModelCache),
            Container.get(SystemDeviceStateReader),
            Container.get(AnswerPrompt),
            Container.get(AnswerParser),
            Container.get(LlmProbe),
            Container.get(AppLogger),
        ),
);
