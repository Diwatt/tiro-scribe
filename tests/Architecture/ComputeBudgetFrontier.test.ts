import { readFileSync } from 'node:fs';

/**
 * Compute-budget frontier - the pipeline and the steps import from
 * ComputeBudget/ only the guichet contract and its answer types: the
 * ComputeBudget interface (with its report), StepRequirements, BudgetAnswer,
 * ComputeTarget and BorrowedModels. Every device decision (signals, policy,
 * pacing, model cache, clocks) lives behind the budget and never crosses.
 */

const PIPELINE_SOURCES = [
    'src/Pipeline/PipelineWorker.ts',
    'src/Pipeline/StepQueue.ts',
    'src/Pipeline/StepGraph.ts',
    'src/Pipeline/Step/Step.ts',
    'src/Pipeline/Step/AsrStep.ts',
    'src/Pipeline/Step/VadStep.ts',
    'src/Pipeline/Step/WindowingStep.ts',
] as const;

const ALLOWED_COMPUTE_BUDGET_IMPORTS = [
    'ComputeBudget/ComputeBudget',
    'ComputeBudget/Data/ComputeBudgetReport',
    'ComputeBudget/Data/StepRequirements',
    'ComputeBudget/Data/BudgetAnswer',
    'ComputeBudget/Data/ComputeTarget',
    'ComputeBudget/BorrowedModels',
] as const;

const violationsOf = (content: string): string[] => {
    const importedLines = content
        .split('\n')
        .filter((line) => /from '\.\/ComputeBudget\//.test(line) || /from '\.\.\/ComputeBudget\//.test(line) || /from '\.\/DeviceSignals\//.test(line) || /from '\.\.\/DeviceSignals\//.test(line));

    return importedLines.filter((line) => !ALLOWED_COMPUTE_BUDGET_IMPORTS.some((allowed) => line.includes(allowed)));
};

describe('compute-budget frontier', () => {
    it.each(PIPELINE_SOURCES)('keeps %s importing only the guichet contract', (path) => {
        const content = readFileSync(path, 'utf-8');

        expect(violationsOf(content)).toEqual([]);
    });

    it('flags the leaks the check exists for', () => {
        const offending = [
            "import { BudgetPolicyDecisionMaker } from '../ComputeBudget/BudgetPolicyDecisionMaker';",
            "import { LoadedModelStore } from './ComputeBudget/LoadedModelStore';",
            "import { DosedComputeBudget } from '../ComputeBudget/DeferredComputeBudget';",
            "import type { DeviceSignals } from '../DeviceSignals/DeviceSignals';",
            "import { RecordingWatch } from '../DeviceSignals/RecordingWatch';",
            "import { ThermalStatus } from './DeviceSignals/ThermalStatus';",
        ];

        for (const source of offending) {
            expect(violationsOf(source)).not.toEqual([]);
        }
        expect(violationsOf("import { StepRequirements } from '../ComputeBudget/Data/StepRequirements';")).toEqual([]);
        expect(violationsOf("import type { BorrowedModels } from './ComputeBudget/BorrowedModels';")).toEqual([]);
    });
});
