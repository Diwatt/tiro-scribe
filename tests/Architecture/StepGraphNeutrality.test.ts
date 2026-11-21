import { readFileSync } from 'node:fs';

/**
 * Step-graph neutrality – the scheduler and the queue must never branch on a
 * step key: order and availability come from the injected StepGraph graph,
 * so adding a step means adding a runner, never editing these two files. The
 * check reads the sources directly: no `switch` over steps, no `StepKey`
 * member access, no key equality test.
 */

const STEP_AGNOSTIC_FILES = [
    'src/Pipeline/Orchestration/PipelineWorker.ts',
    'src/Pipeline/Orchestration/StepQueue.ts',
] as const;

const FORBIDDEN_PATTERNS: readonly [string, RegExp][] = [
    ['a switch statement', /\bswitch\s*\(/],
    ['a `case StepKey` branch', /\bcase\s+StepKey/],
    ['a StepKey member access', /StepKey\.\w+/],
    ['a step-key equality test', /\.getStep\(\)\s*={2,3}|={2,3}\s*\w+\.getStep\(\)/],
];

const violationsOf = (content: string): string[] =>
    FORBIDDEN_PATTERNS.filter(([, pattern]) => pattern.test(content)).map(([label]) => label);

describe('step-graph neutrality', () => {
    it.each(STEP_AGNOSTIC_FILES)('keeps %s free of step-key branching', (path) => {
        const content = readFileSync(path, 'utf-8');

        expect(violationsOf(content)).toEqual([]);
    });

    it('flags the branching patterns the check exists for', () => {
        const offending = [
            'switch (item.getStep()) {',
            'case StepKey.Vad:',
            'if (step === StepKey.Asr) return;',
            'return item.getStep() === StepKey.Asr;',
        ];

        for (const source of offending) {
            expect(violationsOf(source)).not.toEqual([]);
        }
        expect(violationsOf('const runner = this.registry.getRunner(item.getStep());')).toEqual([]);
    });
});
