import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DeviceStatus } from 'device-status';
import { File, Paths } from 'expo-file-system';
import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { LlmRunner } from '@/InferenceModel';
import type { Clock } from '@/Pipeline';
import { CollationDeltaFormatter, EncounterCollator, ModelCache, SystemClock } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { LlmBenchBundleResolver } from '../Benchmark/LlmBenchBundleResolver';
import { LlmBenchBundle, LlmBenchBundleSource } from '../Value/LlmBenchBundle';
import { LlmBenchPrompt, LlmBenchPromptKind } from '../Value/LlmBenchPrompt';
import { LlmBenchPromptOutput } from '../Value/LlmBenchPromptOutput';

dayjs.extend(utc);

/**
 * LlmRuntimeBenchState - the J4.0 bench: load one LLM bundle (local `llm-bench`
 * folder or the `llm` capability), run three prompts, dispose, and read the
 * available-memory deltas. prefill and generate block the JS thread, so no timer
 * samples the peak: it is read between prompts.
 */
export class LlmRuntimeBenchState {
    public static readonly BYTES_PER_MEGABYTE = 1024 * 1024;

    /** 1 token is about 3.5 characters of French: nine thousand characters land
     * the long prompt in the 2 000-2 500 token window of the plan. */
    public static readonly LONG_PROMPT_TARGET_CHARS = 9_000;

    public static readonly MAX_NEW_TOKENS = 64;

    public static readonly METRICS_FILE_NAME = 'metrics.jsonl';

    public static readonly OUTPUTS_FILE_NAME = 'outputs.jsonl';

    public static readonly PREFILL_CHUNK_SIZE = 512;

    /** The report keeps one short preview per synthetic prompt: enough to see a
     * silent EOS or noise without dumping the whole generation. */
    public static readonly REPORT_EXCERPT_CHARS = 200;

    public static readonly SETTLE_DELAY_MS = 2_000;

    private static readonly FAILED_MARKER = 'failed';

    private static readonly LONG_PROMPT_DIALOGUE_BLOCK =
        "Thérapeute : Comment s'est passée la semaine depuis notre dernière séance ?\n" +
        "Patient : Plutôt bien, même si j'ai eu du mal à dormir les deux premières nuits.\n" +
        'Thérapeute : Vous avez une idée de ce qui a perturbé votre sommeil ?\n' +
        'Patient : Je repensais beaucoup au travail, aux délais qui s’accumulent.\n' +
        'Thérapeute : Et quand vous repensez à ces délais, que se passe-t-il dans votre corps ?\n' +
        "Patient : Une tension dans la poitrine, comme si je n'arrivais pas à respirer complètement.\n" +
        'Thérapeute : Nous avons déjà travaillé cette sensation, vous souvenez-vous de ce qui l’apaise ?\n' +
        "Patient : La respiration en trois temps, celle qu'on avait essayée au début.\n\n";

    private static readonly LONG_PROMPT_HEADER =
        "Tu arbitres la transcription d'une séance entre un thérapeute et son patient. " +
        "Les échanges ci-dessous sont la fenêtre de dialogue retenue pour la séance, dans l'ordre chronologique.\n\n";

    private static readonly SHORT_PROMPT_TEXT = 'Réponds OK.';

    public readonly error = observable<string | null>(null);

    public readonly isRunning = observable(false);

    public readonly localBundlePath = observable<string | null>(null);

    public readonly outputsPath = observable<string | null>(null);

    public readonly report = observable<string | null>(null);

    public readonly status = observable('idle');

    public constructor(
        private readonly clock: Clock,
        private readonly deviceStatus: DeviceStatus,
        private readonly modelCache: ModelCache,
        private readonly bundleResolver: LlmBenchBundleResolver,
        private readonly encounterRepository: EncounterRepository,
        private readonly encounterCollator: EncounterCollator,
        private readonly createLlmRunner: () => LlmRunner,
        private readonly logger: AppLogger,
    ) {
        this.refreshLocalBundle();
    }

    /** Re-reads the local bundle folder so the card shows what the next run will
     * load, without touching the network. */
    public refreshLocalBundle(): void {
        const bundle = this.bundleResolver.findLocal();
        this.localBundlePath.set(bundle === null ? null : bundle.modelPath);
    }

    /** Runs the three prompts on one loaded bundle, then frees it. Errors land in
     * the state, never as a rejection. */
    public async run(): Promise<void> {
        if (this.isRunning.get()) {
            return;
        }
        this.error.set(null);
        this.report.set(null);
        this.isRunning.set(true);
        this.status.set('freeing the resident models');
        let bundle: LlmBenchBundle | null = null;
        let llmRunner: LlmRunner | null = null;
        let metricsWriter: BenchMetricsWriter | null = null;
        let runId: string | null = null;
        let availableBytesBefore: number | null = null;
        let availableBytesAfterLoad: number | null = null;
        const promptSummaries: string[] = [];
        const promptFailures: string[] = [];
        const promptOutputs: LlmBenchPromptOutput[] = [];
        try {
            await this.modelCache.freeExcept([]);
            availableBytesBefore = await this.getAvailableBytes();
            this.status.set('resolving the llm bundle');
            bundle = await this.bundleResolver.resolve();
            this.localBundlePath.set(bundle.source === LlmBenchBundleSource.Local ? bundle.modelPath : null);
            runId = LlmRuntimeBenchState.getRunIdOf(dayjs.utc());
            metricsWriter = new BenchMetricsWriter(
                runId,
                `${LlmRuntimeBenchState.getDocumentsPath()}bench/${runId}/${LlmRuntimeBenchState.METRICS_FILE_NAME}`,
            );
            llmRunner = this.createLlmRunner();
            this.status.set('loading the llm bundle');
            await llmRunner.load(bundle);
            availableBytesAfterLoad = await this.getAvailableBytes();
            LlmRuntimeBenchState.recordLoadMetrics(
                metricsWriter,
                bundle,
                llmRunner.getLoadMs(),
                llmRunner.getKvCacheState(),
                availableBytesBefore,
                availableBytesAfterLoad,
            );
            const prompts = await this.getPromptsOf();
            for (const [index, prompt] of prompts.entries()) {
                this.status.set(`generating ${index + 1}/${prompts.length} (${prompt.kind})`);
                const promptRun = await this.measurePrompt(llmRunner, metricsWriter, prompt, bundle, availableBytesBefore);
                promptSummaries.push(promptRun.summary);
                if (promptRun.failure !== null) {
                    promptFailures.push(promptRun.failure);
                }
                if (promptRun.outputText !== null) {
                    promptOutputs.push(new LlmBenchPromptOutput(prompt.kind, promptRun.outputText));
                }
            }
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.error.set(message);
            this.logger.error('[LlmRuntimeBenchState] run failed', { message });
        } finally {
            this.status.set('disposing the llm bundle');
            llmRunner?.dispose();
            const availableBytesAfterDispose = await this.getAvailableBytes();
            await this.clock.sleep(LlmRuntimeBenchState.SETTLE_DELAY_MS);
            const availableBytesAfterSettle = await this.getAvailableBytes();
            await this.modelCache.freeExcept([]);
            if (metricsWriter !== null && bundle !== null) {
                LlmRuntimeBenchState.recordMemoryMetrics(
                    metricsWriter,
                    bundle,
                    availableBytesBefore,
                    availableBytesAfterDispose,
                    availableBytesAfterSettle,
                );
                this.logger.debug('[LlmRuntimeBenchState] metrics written', {
                    summary: await metricsWriter.flush(),
                });
            }
            if (runId !== null && bundle !== null) {
                await this.writeOutputs(runId, bundle, promptOutputs);
            }
            if (promptFailures.length > 0 && promptFailures.length === promptSummaries.length) {
                this.error.set(promptFailures[0]);
            }
            if (this.error.get() === null && bundle !== null && llmRunner !== null) {
                this.report.set(
                    LlmRuntimeBenchState.getReportOf(
                        bundle,
                        llmRunner.getLoadMs(),
                        promptSummaries,
                        availableBytesBefore,
                        availableBytesAfterSettle,
                    ),
                );
            }
            this.isRunning.set(false);
            this.status.set('idle');
        }
    }

    private async getAvailableBytes(): Promise<number | null> {
        try {
            return (await this.deviceStatus.getMemoryStatus()).availableBytes;
        } catch (error: unknown) {
            this.logger.warn('[LlmRuntimeBenchState] memory reading unavailable', {
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    private async getPromptsOf(): Promise<readonly LlmBenchPrompt[]> {
        const prompts = [new LlmBenchPrompt(LlmBenchPromptKind.Short, LlmRuntimeBenchState.SHORT_PROMPT_TEXT)];
        const deltaText = await this.readDeltaText();
        if (deltaText !== null) {
            prompts.push(new LlmBenchPrompt(LlmBenchPromptKind.Delta, deltaText));
        }
        prompts.push(new LlmBenchPrompt(LlmBenchPromptKind.Long, LlmRuntimeBenchState.getLongPromptTextOf()));

        return prompts;
    }

    private async measurePrompt(
        llmRunner: LlmRunner,
        metricsWriter: BenchMetricsWriter,
        prompt: LlmBenchPrompt,
        bundle: LlmBenchBundle,
        availableBytesBefore: number | null,
    ): Promise<{ failure: string | null; outputText: string | null; summary: string }> {
        const labels = LlmRuntimeBenchState.getPromptLabelsOf(bundle, prompt.kind);
        const tokens: string[] = [];
        llmRunner.reset();
        const startedAtMs = Date.now();
        let firstTokenAtMs: number | null = null;
        try {
            const stats = await llmRunner.generateChat(prompt.text, LlmRuntimeBenchState.getGenerationConfig(), (token) => {
                firstTokenAtMs ??= Date.now();
                tokens.push(token);
            });
            const wallMs = Date.now() - startedAtMs;
            const timeToFirstTokenMs = firstTokenAtMs === null ? null : firstTokenAtMs - startedAtMs;
            const kvCacheState = llmRunner.getKvCacheState();
            const availableBytesAfterPrompt = await this.getAvailableBytes();
            metricsWriter.record('prompt_chars', prompt.text.length, 'count', labels);
            metricsWriter.record('prefill_tokens', stats.prefill.numTokens, 'count', labels);
            metricsWriter.record('prefill_ms', stats.prefill.durationMs, 'ms', labels);
            metricsWriter.record('prefill_tok_s', stats.prefill.tokensPerSecond, 'tokens/s', labels);
            metricsWriter.record('decode_tokens', stats.numTokens, 'count', labels);
            metricsWriter.record('decode_ms', stats.durationMs, 'ms', labels);
            metricsWriter.record('decode_tok_s', stats.tokensPerSecond, 'tokens/s', labels);
            LlmRuntimeBenchState.recordIfPresent(metricsWriter, 'ttft_ms', timeToFirstTokenMs, 'ms', labels);
            metricsWriter.record('prompt_wall_ms', wallMs, 'ms', labels);
            metricsWriter.record('kv_pos', kvCacheState.pos, 'count', labels);
            metricsWriter.record('kv_max_context_len', kvCacheState.maxContextLen, 'count', labels);
            metricsWriter.record('kv_usage_ratio', kvCacheState.usageRatio, 'ratio', labels);
            LlmRuntimeBenchState.recordIfPresent(
                metricsWriter,
                'available_bytes_after_prompt',
                availableBytesAfterPrompt,
                'bytes',
                labels,
            );
            LlmRuntimeBenchState.recordUsedBytes(
                metricsWriter,
                'used_bytes_after_prompt',
                availableBytesBefore,
                availableBytesAfterPrompt,
                labels,
            );

            // The encounter delta carries session content: its generation is
            // never kept, only its timings.
            const outputText = prompt.kind === LlmBenchPromptKind.Delta ? null : tokens.join('');
            const summary =
                `${prompt.kind}: ${prompt.text.length} chars, ` +
                `${stats.prefill.numTokens} prefill tok @ ${Math.round(stats.prefill.tokensPerSecond)} tok/s, ` +
                `${stats.numTokens} decode tok @ ${Math.round(stats.tokensPerSecond)} tok/s, ` +
                `TTFT ${timeToFirstTokenMs ?? 'n/a'} ms, ctx ${kvCacheState.pos}/${kvCacheState.maxContextLen}`;

            return {
                failure: null,
                outputText,
                summary:
                    outputText === null
                        ? summary
                        : `${summary}\n    "${LlmRuntimeBenchState.getExcerptOf(outputText)}"`,
            };
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            metricsWriter.record('prompt_failed', 1, 'flag', labels);
            this.logger.warn('[LlmRuntimeBenchState] prompt failed', { prompt: prompt.kind, message });

            return {
                failure: `${prompt.kind} prompt failed: ${message}`,
                outputText: null,
                summary: `${prompt.kind}: ${LlmRuntimeBenchState.FAILED_MARKER} - ${message}`,
            };
        }
    }

    /** The last encounter's collation delta, or null while there is no attributed
     * transcript or no divergent turn to arbitrate. */
    private async readDeltaText(): Promise<string | null> {
        try {
            const encounter = await this.encounterRepository.findLatest();
            if (encounter === null) {
                return null;
            }
            const collated = await this.encounterCollator.collate(encounter);

            return collated === null ? null : CollationDeltaFormatter.getTextOf(collated);
        } catch (error: unknown) {
            this.logger.warn('[LlmRuntimeBenchState] no collation delta for the bench', {
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    /** Writes the synthetic prompts' generations next to the metrics: the archive
     * reads back to see whether the model emits text at all. */
    private async writeOutputs(
        runId: string,
        bundle: LlmBenchBundle,
        outputs: readonly LlmBenchPromptOutput[],
    ): Promise<void> {
        if (outputs.length === 0) {
            return;
        }
        const filePath = `${LlmRuntimeBenchState.getDocumentsPath()}bench/${runId}/${LlmRuntimeBenchState.OUTPUTS_FILE_NAME}`;
        const lines = outputs.map((output) =>
            JSON.stringify({
                model: LlmRuntimeBenchState.getFileNameOf(bundle.modelPath),
                prompt: output.kind,
                text: output.text,
            }),
        );
        const file = new File(`file://${filePath}`);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        await file.write(`${lines.join('\n')}\n`);
        this.outputsPath.set(filePath);
    }

    private static formatMegabytes(megabytes: number | null): string {
        return megabytes === null ? 'unavailable' : `${Math.round(megabytes)} MB`;
    }

    private static getDocumentsPath(): string {
        return Paths.document.uri.replace('file://', '');
    }

    private static getExcerptOf(text: string): string {
        const flattened = text.split('\n').join(' ').trim();

        return flattened.length <= LlmRuntimeBenchState.REPORT_EXCERPT_CHARS
            ? flattened
            : `${flattened.slice(0, LlmRuntimeBenchState.REPORT_EXCERPT_CHARS)}…`;
    }

    private static getFileNameOf(path: string): string {
        return path.split('/').pop() ?? path;
    }

    private static getGenerationConfig(): llm.LLMGenerationConfig {
        return {
            enableThinking: false,
            maxNewTokens: LlmRuntimeBenchState.MAX_NEW_TOKENS,
            prefillLen: LlmRuntimeBenchState.PREFILL_CHUNK_SIZE,
            temperature: 0,
            topK: 1,
        };
    }

    private static getLongPromptTextOf(): string {
        const blocks: string[] = [];
        let length = LlmRuntimeBenchState.LONG_PROMPT_HEADER.length;
        while (length < LlmRuntimeBenchState.LONG_PROMPT_TARGET_CHARS) {
            blocks.push(LlmRuntimeBenchState.LONG_PROMPT_DIALOGUE_BLOCK);
            length += LlmRuntimeBenchState.LONG_PROMPT_DIALOGUE_BLOCK.length;
        }

        return `${LlmRuntimeBenchState.LONG_PROMPT_HEADER}${blocks.join('')}`;
    }

    private static getMegabytesBetween(before: number | null, after: number | null): number | null {
        if (before === null || after === null) {
            return null;
        }

        return (before - after) / LlmRuntimeBenchState.BYTES_PER_MEGABYTE;
    }

    private static getPromptLabelsOf(
        bundle: LlmBenchBundle,
        promptKind: LlmBenchPromptKind,
    ): Readonly<Record<string, string | number>> {
        return {
            ...LlmRuntimeBenchState.getRunLabelsOf(bundle),
            prompt: promptKind,
        };
    }

    private static getReportOf(
        bundle: LlmBenchBundle,
        loadMs: number,
        promptSummaries: readonly string[],
        availableBytesBefore: number | null,
        availableBytesAfterSettle: number | null,
    ): string {
        const usedMb = LlmRuntimeBenchState.getMegabytesBetween(availableBytesBefore, availableBytesAfterSettle);

        return (
            `${bundle.source} bundle ${LlmRuntimeBenchState.getFileNameOf(bundle.modelPath)} · load ${loadMs} ms · ` +
            `RAM used after dispose and settle: ${LlmRuntimeBenchState.formatMegabytes(usedMb)}\n` +
            promptSummaries.join('\n')
        );
    }

    private static getRunIdOf(moment: dayjs.Dayjs): string {
        return `llm-runtime-${moment.format('YYYYMMDD-HHmmss')}`;
    }

    private static getRunLabelsOf(bundle: LlmBenchBundle): Readonly<Record<string, string | number>> {
        return {
            bundle: bundle.source,
            model: LlmRuntimeBenchState.getFileNameOf(bundle.modelPath),
        };
    }

    private static recordIfPresent(
        metricsWriter: BenchMetricsWriter,
        metric: string,
        value: number | null,
        unit: string,
        labels: Readonly<Record<string, string | number>>,
    ): void {
        if (value !== null) {
            metricsWriter.record(metric, value, unit, labels);
        }
    }

    private static recordLoadMetrics(
        metricsWriter: BenchMetricsWriter,
        bundle: LlmBenchBundle,
        loadMs: number,
        kvCacheState: llm.LLMKVCacheState,
        availableBytesBefore: number | null,
        availableBytesAfterLoad: number | null,
    ): void {
        const labels = LlmRuntimeBenchState.getRunLabelsOf(bundle);
        metricsWriter.record('load_ms', loadMs, 'ms', labels);
        metricsWriter.record('kv_max_context_len', kvCacheState.maxContextLen, 'count', labels);
        LlmRuntimeBenchState.recordIfPresent(metricsWriter, 'available_bytes_before', availableBytesBefore, 'bytes', labels);
        LlmRuntimeBenchState.recordIfPresent(metricsWriter, 'available_bytes_after_load', availableBytesAfterLoad, 'bytes', labels);
        LlmRuntimeBenchState.recordUsedBytes(
            metricsWriter,
            'used_bytes_after_load',
            availableBytesBefore,
            availableBytesAfterLoad,
            labels,
        );
    }

    private static recordMemoryMetrics(
        metricsWriter: BenchMetricsWriter,
        bundle: LlmBenchBundle,
        availableBytesBefore: number | null,
        availableBytesAfterDispose: number | null,
        availableBytesAfterSettle: number | null,
    ): void {
        const labels = LlmRuntimeBenchState.getRunLabelsOf(bundle);
        LlmRuntimeBenchState.recordIfPresent(metricsWriter, 'available_bytes_after_dispose', availableBytesAfterDispose, 'bytes', labels);
        LlmRuntimeBenchState.recordIfPresent(metricsWriter, 'available_bytes_after_settle', availableBytesAfterSettle, 'bytes', labels);
        LlmRuntimeBenchState.recordUsedBytes(
            metricsWriter,
            'used_bytes_after_dispose',
            availableBytesBefore,
            availableBytesAfterDispose,
            labels,
        );
        LlmRuntimeBenchState.recordUsedBytes(
            metricsWriter,
            'used_bytes_after_settle',
            availableBytesBefore,
            availableBytesAfterSettle,
            labels,
        );
    }

    private static recordUsedBytes(
        metricsWriter: BenchMetricsWriter,
        metric: string,
        before: number | null,
        after: number | null,
        labels: Readonly<Record<string, string | number>>,
    ): void {
        if (before !== null && after !== null) {
            metricsWriter.record(metric, before - after, 'bytes', labels);
        }
    }
}

Container.register(
    LlmRuntimeBenchState,
    () =>
        new LlmRuntimeBenchState(
            Container.get(SystemClock),
            new DeviceStatus(),
            Container.get(ModelCache),
            Container.get(LlmBenchBundleResolver),
            Container.get(EncounterRepository),
            Container.get(EncounterCollator),
            Container.factory(LlmRunner),
            Container.get(AppLogger),
        ),
);
