import { readFileSync } from 'node:fs';
import { readdirSync } from 'node:fs';

/**
 * StepJobThrottler frontier - the pipeline and the steps import from the throttle
 * folders only the admission desk class and its contract types:
 * StepJobThrottler, StepDemand, Permission, Grant, Refusal, Postponement,
 * PassReport, ComputeTarget and ReservedModelCollection. Every device decision (signals, pace policy,
 * model cache, clocks) lives behind the throttler and never crosses. The vocabulary
 * guard keeps the folder's naming clean too: no pacing or choice survives in
 * it - the pace policy decides, the throttle carries the decision.
 */

const PIPELINE_SOURCES = [
    'src/Pipeline/Orchestration/PipelineWorker.ts',
    'src/Pipeline/Orchestration/StepQueue.ts',
    'src/Pipeline/Orchestration/StepGraph.ts',
    'src/Pipeline/Step/Step.ts',
    'src/Pipeline/Step/AsrStep.ts',
    'src/Pipeline/Step/VadStep.ts',
    'src/Pipeline/Step/AsrSegmentPlanningStep.ts',
] as const;

const ALLOWED_THROTTLE_IMPORTS = [
    'Throttle/StepJobThrottler',
    'Throttle/Value/StepDemand',
    'Throttle/Value/Permission',
    'Throttle/Value/Grant',
    'Throttle/Value/Refusal',
    'Throttle/Value/Verdict',
    'Throttle/Value/PassReport',
    'Throttle/Value/ComputeTarget',
    'Throttle/Postponement/Value/Postponement',
    'ModelLoading/Value/ReservedModelCollection',
] as const;

const violationsOf = (content: string): string[] => {
    const importedLines = content
        .split('\n')
        .filter(
            (line) =>
                /from '\.\/Throttle\//.test(line) ||
                /from '\.\.\/Throttle\//.test(line) ||
                /from '\.\/ModelLoading\//.test(line) ||
                /from '\.\.\/ModelLoading\//.test(line) ||
                /from '\.\/DeviceState\//.test(line) ||
                /from '\.\.\/DeviceState\//.test(line),
        );

    return importedLines.filter((line) => !ALLOWED_THROTTLE_IMPORTS.some((allowed) => line.includes(allowed)));
};

const FORBIDDEN_WORDS = /pacing|choice/i;

const stepJobThrottlerSources = (): string[] => {
    return readdirSync('src/Pipeline/Throttle', { recursive: true, encoding: 'utf-8' })
        .filter((path) => path.endsWith('.ts'))
        .map((path) => `src/Pipeline/Throttle/${path}`);
};

describe('throttle frontier', () => {
    it.each(PIPELINE_SOURCES)('keeps %s importing only the admission contract', (path) => {
        const content = readFileSync(path, 'utf-8');

        expect(violationsOf(content)).toEqual([]);
    });

    it('keeps the pace vocabulary in the folder: no pacing or choice anywhere', () => {
        const offenders: string[] = [];
        for (const path of stepJobThrottlerSources()) {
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
            "import { Policy } from '../Throttle/Pace/Policy';",
            "import { ModelCache } from './ModelLoading/ModelCache';",
            "import { PaceDecision } from './Throttle/Pace/Value/PaceDecision';",
            "import type { DeviceStateReader } from '../DeviceState/DeviceStateReader';",
            "import { RecordingStatus } from '../DeviceState/RecordingStatus';",
            "import { ThermalStatus } from './DeviceState/Value/ThermalStatus';",
        ];

        for (const source of offending) {
            expect(violationsOf(source)).not.toEqual([]);
        }
        expect(violationsOf("import { StepDemand } from '../Throttle/Value/StepDemand';")).toEqual([]);
        expect(violationsOf("import type { ReservedModelCollection } from '../ModelLoading/Value/ReservedModelCollection';")).toEqual([]);
    });
});
