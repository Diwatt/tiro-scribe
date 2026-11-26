import { readFileSync } from 'node:fs';
import { readdirSync } from 'node:fs';

/**
 * Compute-budget frontier - the pipeline and the steps import from the
 * budget folders only the guichet classes and their answer types:
 * ComputeBudget (with its report), StepNeeds, BudgetAnswer, ComputeTarget
 * and ReservedModels. Every device decision (signals, pace rules, model
 * cache, clocks) lives behind the budget and never crosses. The vocabulary
 * guard keeps the folder's naming clean too: no pacing, policy or choice
 * survives in it - the pace rules decide, the budget carries the decision.
 */

const PIPELINE_SOURCES = [
    'src/Pipeline/Orchestration/PipelineWorker.ts',
    'src/Pipeline/Orchestration/StepQueue.ts',
    'src/Pipeline/Orchestration/StepGraph.ts',
    'src/Pipeline/Step/Step.ts',
    'src/Pipeline/Step/AsrStep.ts',
    'src/Pipeline/Step/VadStep.ts',
    'src/Pipeline/Step/SegmentingStep.ts',
] as const;

const ALLOWED_BUDGET_IMPORTS = [
    'ComputeBudget/ComputeBudget',
    'ComputeBudget/Data/UnitReport',
    'ComputeBudget/Data/StepNeeds',
    'ComputeBudget/Data/BudgetAnswer',
    'ComputeBudget/Data/ComputeTarget',
    'ModelLoading/ReservedModels',
] as const;

const violationsOf = (content: string): string[] => {
    const importedLines = content
        .split('\n')
        .filter(
            (line) =>
                /from '\.\/ComputeBudget\//.test(line) ||
                /from '\.\.\/ComputeBudget\//.test(line) ||
                /from '\.\/ModelLoading\//.test(line) ||
                /from '\.\.\/ModelLoading\//.test(line) ||
                /from '\.\/DeviceState\//.test(line) ||
                /from '\.\.\/DeviceState\//.test(line),
        );

    return importedLines.filter((line) => !ALLOWED_BUDGET_IMPORTS.some((allowed) => line.includes(allowed)));
};

const FORBIDDEN_WORDS = /pacing|policy|choice/i;

const computeBudgetSources = (): string[] => {
    return readdirSync('src/Pipeline/ComputeBudget', { recursive: true, encoding: 'utf-8' })
        .filter((path) => path.endsWith('.ts'))
        .map((path) => `src/Pipeline/ComputeBudget/${path}`);
};

describe('compute-budget frontier', () => {
    it.each(PIPELINE_SOURCES)('keeps %s importing only the guichet contract', (path) => {
        const content = readFileSync(path, 'utf-8');

        expect(violationsOf(content)).toEqual([]);
    });

    it('keeps the pace vocabulary in the folder: no pacing, policy or choice anywhere', () => {
        const offenders: string[] = [];
        for (const path of computeBudgetSources()) {
            const lines = readFileSync(path, 'utf-8').split('\n');
            lines.forEach((line, index) => {
                if (FORBIDDEN_WORDS.test(line)) {
                    offenders.push(`${path}:${index + 1} ${line.trim()}`);
                }
            });
        }

        expect(offenders).toEqual([]);
    });

    it('flags the leaks the check exists for', () => {
        const offending = [
            "import { PaceRules } from '../ComputeBudget/PaceRules';",
            "import { ModelCache } from './ModelLoading/ModelCache';",
            "import { PaceDecision } from './ComputeBudget/Data/PaceDecision';",
            "import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';",
            "import { RecordingStatus } from '../DeviceState/RecordingStatus';",
            "import { ThermalStatus } from './DeviceState/ThermalStatus';",
        ];

        for (const source of offending) {
            expect(violationsOf(source)).not.toEqual([]);
        }
        expect(violationsOf("import { StepNeeds } from '../ComputeBudget/Data/StepNeeds';")).toEqual([]);
        expect(violationsOf("import type { ReservedModels } from '../ModelLoading/ReservedModels';")).toEqual([]);
    });
});
