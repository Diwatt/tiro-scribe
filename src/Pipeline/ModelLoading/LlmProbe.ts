import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ModelVariantContract } from '@/InferenceModel/Installation/ModelVariantContract';
import type { DeviceMemory } from '../DeviceState/Value/DeviceMemory';

export enum LlmProbeEvent {
    LlmGenerate = 'llm_generate',
    ModelLoad = 'model_load',
    ModelUnload = 'model_unload',
}

export enum LlmProbePhase {
    Map = 'map',
    Pseudonym = 'pseudonym',
    Reduce = 'reduce',
    SinglePass = 'single_pass',
    Synthesis = 'synthesis',
}

/**
 * LlmProbe - passive numeric probe of the LLM stack: model loads and unloads,
 * and generation timings. It logs counters, durations and catalogue ids only,
 * never transcript, prompt, summary or subject text.
 */
export class LlmProbe {
    public static readonly PREFIX = '[LlmProbe]';
    public static readonly BYTES_PER_MEGABYTE = 1_000_000;

    private readonly logger: AppLogger | null;

    public constructor(logger: AppLogger | null) {
        this.logger = logger;
    }

    public logGeneration(phase: LlmProbePhase, stats: llm.LLMGenerationStats, maxNewTokens: number): void {
        const promptTokens = stats.prefill.numTokens;
        const outputTokens = stats.numTokens;
        const prefillMs = stats.prefill.durationMs;
        const decodeMs = stats.durationMs;
        this.emit({
            event: LlmProbeEvent.LlmGenerate,
            phase,
            promptTokens,
            outputTokens,
            prefillMs,
            decodeMs,
            totalMs: prefillMs + decodeMs,
            prefillTokPerSec: LlmProbe.roundOne(prefillMs > 0 ? promptTokens / (prefillMs / 1000) : 0),
            decodeMsPerTok: LlmProbe.roundOne(outputTokens > 0 ? decodeMs / outputTokens : 0),
            hitCeiling: outputTokens >= maxNewTokens,
        });
    }

    public logModelLoad(
        capability: string,
        wasWarm: boolean,
        unloadMs: number | null,
        loadMs: number,
        memory: DeviceMemory | null,
    ): void {
        if (!LlmProbe.isProbed(capability)) {
            return;
        }
        this.emit({
            event: LlmProbeEvent.ModelLoad,
            capability,
            modelId: LlmProbe.getModelId(capability),
            wasWarm,
            unloadMs,
            loadMs,
            availableRamBeforeMb: LlmProbe.getAvailableRamMb(memory),
            availableRamAfterMb: null,
        });
    }

    public logModelUnload(capability: string, unloadMs: number): void {
        if (!LlmProbe.isProbed(capability)) {
            return;
        }
        this.emit({
            event: LlmProbeEvent.ModelUnload,
            capability,
            modelId: LlmProbe.getModelId(capability),
            unloadMs,
        });
    }

    public static isProbed(capability: string): boolean {
        return (
            capability === ModelVariantContract.LLM_CAPABILITY ||
            capability === ModelVariantContract.EMBEDDING_CAPABILITY
        );
    }

    public static silent(): LlmProbe {
        return new LlmProbe(null);
    }

    private emit(payload: Readonly<Record<string, boolean | number | string | null>>): void {
        if (this.logger === null) {
            return;
        }
        this.logger.info(`${LlmProbe.PREFIX} ${JSON.stringify(payload)}`);
    }

    private static getAvailableRamMb(memory: DeviceMemory | null): number | null {
        if (memory === null) {
            return null;
        }

        return Math.round(memory.availableBytes / LlmProbe.BYTES_PER_MEGABYTE);
    }

    private static getModelId(capability: string): string {
        return ModelVariantContract.getExpectedVariantId(capability) ?? capability;
    }

    private static roundOne(value: number): number {
        return Math.round(value * 10) / 10;
    }
}

Container.register(LlmProbe, () => new LlmProbe(Container.get(AppLogger)));
