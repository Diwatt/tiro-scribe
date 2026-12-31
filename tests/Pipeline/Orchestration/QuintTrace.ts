import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';
import { type LifecycleAction, LifecycleActionKind } from './LifecycleAction';
import { LifecycleStepDefinition } from './LifecycleStepDefinition';

const EXPECTATION_SCHEMA = z.object({
    cursor: z.record(z.string(), z.number().int().nonnegative()),
    hasOutput: z.record(z.string(), z.boolean()),
    isCompleted: z.record(z.string(), z.boolean()),
    isAudioOnDisk: z.boolean(),
});
const EVENT_SCHEMA = z.object({
    kind: z.nativeEnum(LifecycleActionKind),
    step: z.string().nullable(),
    expect: EXPECTATION_SCHEMA,
});
const TRACE_SCHEMA = z.object({
    format: z.literal('quint-trace-v1'),
    scenario: z.string(),
    source: z.string(),
    events: z.array(EVENT_SCHEMA),
});

const STEP_REQUIRED_KINDS = new Set<LifecycleActionKind>([
    LifecycleActionKind.Run,
    LifecycleActionKind.FailJob,
    LifecycleActionKind.Restart,
    LifecycleActionKind.BumpVersion,
]);

export class QuintTraceExpectation {
    private constructor(
        public readonly cursors: ReadonlyMap<StepKey, number>,
        public readonly hasOutput: ReadonlyMap<StepKey, boolean>,
        public readonly isCompleted: ReadonlyMap<StepKey, boolean>,
        public readonly isAudioOnDisk: boolean,
    ) {}

    public static fromSchema(raw: z.infer<typeof EXPECTATION_SCHEMA>): QuintTraceExpectation {
        return new QuintTraceExpectation(
            QuintTraceExpectation.toStepMap(raw.cursor),
            QuintTraceExpectation.toStepMap(raw.hasOutput),
            QuintTraceExpectation.toStepMap(raw.isCompleted),
            raw.isAudioOnDisk,
        );
    }

    private static toStepMap<T>(entries: Record<string, T>): ReadonlyMap<StepKey, T> {
        const map = new Map<StepKey, T>();
        for (const [modelName, value] of Object.entries(entries)) {
            map.set(LifecycleStepDefinition.findByModelName(modelName).key, value);
        }
        for (const definition of LifecycleStepDefinition.ALL) {
            if (!map.has(definition.key)) {
                throw new PipelineException(`the Quint trace expectation omits ${definition.modelName}`);
            }
        }

        return map;
    }
}

export class QuintTraceEvent {
    private constructor(
        public readonly kind: LifecycleActionKind,
        public readonly step: StepKey | null,
        public readonly expectation: QuintTraceExpectation,
    ) {}

    public static fromSchema(raw: z.infer<typeof EVENT_SCHEMA>): QuintTraceEvent {
        return new QuintTraceEvent(
            raw.kind,
            raw.step === null ? null : LifecycleStepDefinition.findByModelName(raw.step).key,
            QuintTraceExpectation.fromSchema(raw.expect),
        );
    }

    public toAction(): LifecycleAction {
        if (STEP_REQUIRED_KINDS.has(this.kind) && this.step === null) {
            throw new PipelineException(`the Quint trace ${this.kind} event carries no step`);
        }

        return {
            kind: this.kind,
            step: this.step ?? StepKey.Vad,
            crashAfter: 0,
        };
    }
}

export class QuintTrace {
    public static readonly DIRECTORY = 'tests/Pipeline/Orchestration/__fixtures__/quint-traces';

    private constructor(
        public readonly scenario: string,
        public readonly source: string,
        public readonly events: readonly QuintTraceEvent[],
    ) {}

    public static loadAll(): readonly QuintTrace[] {
        const fileNames = readdirSync(QuintTrace.DIRECTORY)
            .filter((fileName) => fileName.endsWith('.trace.json'))
            .sort();
        if (fileNames.length === 0) {
            throw new PipelineException('no Quint trace fixture found; run pnpm run quint:traces');
        }

        return fileNames.map((fileName) => QuintTrace.load(join(QuintTrace.DIRECTORY, fileName)));
    }

    private static load(filePath: string): QuintTrace {
        const rawTrace: unknown = JSON.parse(readFileSync(filePath, 'utf-8'));
        const trace = TRACE_SCHEMA.parse(rawTrace);

        return new QuintTrace(trace.scenario, trace.source, trace.events.map(QuintTraceEvent.fromSchema));
    }
}
