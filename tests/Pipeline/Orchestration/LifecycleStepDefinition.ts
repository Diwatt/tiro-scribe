import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';

/**
 * The lifecycle projection of the step graph used by the property test and the
 * Quint model parity check: three steps, their declared job count and whether
 * they read the encrypted recording. The model name is the key used in
 * AudioLifecycle.qnt and its trace fixtures.
 */
export class LifecycleStepDefinition {
    public static readonly VAD = new LifecycleStepDefinition(StepKey.Vad, 'vad', [], 2, true);
    public static readonly ASR = new LifecycleStepDefinition(StepKey.Asr, 'asr', [StepKey.Vad], 2, true);
    public static readonly SUMMARY = new LifecycleStepDefinition(
        StepKey.EncounterSummary,
        'summary',
        [StepKey.Asr],
        1,
        false,
    );
    public static readonly ALL: readonly LifecycleStepDefinition[] = [
        LifecycleStepDefinition.VAD,
        LifecycleStepDefinition.ASR,
        LifecycleStepDefinition.SUMMARY,
    ];

    private constructor(
        public readonly key: StepKey,
        public readonly modelName: string,
        public readonly dependsOn: readonly StepKey[],
        public readonly nbJobs: number,
        public readonly isAudioRequired: boolean,
    ) {}

    public static findByKey(key: StepKey): LifecycleStepDefinition {
        const definition = LifecycleStepDefinition.ALL.find((candidate) => candidate.key === key);
        if (definition === undefined) {
            throw new PipelineException(`no lifecycle step declares ${key}`);
        }

        return definition;
    }

    public static findByModelName(modelName: string): LifecycleStepDefinition {
        const definition = LifecycleStepDefinition.ALL.find((candidate) => candidate.modelName === modelName);
        if (definition === undefined) {
            throw new PipelineException(`no lifecycle step declares the model name ${modelName}`);
        }

        return definition;
    }
}
