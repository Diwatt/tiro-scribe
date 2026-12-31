import { readFileSync } from 'node:fs';
import { Lang, parse } from '@ast-grep/napi';

/**
 * Step-graph neutrality – the scheduler and the queue must never branch on a
 * step key: order and availability come from the injected StepGraph graph,
 * so adding a step means adding a runner, never editing these two files. The
 * AST check rejects a `switch`, a `StepKey` member access and a `.getStep()`
 * equality test without matching comments or strings.
 */

const STEP_AGNOSTIC_FILES = [
    'src/Pipeline/Orchestration/PipelineWorker.ts',
    'src/Pipeline/Orchestration/StepQueue.ts',
] as const;

const EQUALITY_OPERATORS = new Set(['==', '===', '!=', '!==']);

const violationsOf = (content: string): string[] => {
    const root = parse(Lang.Tsx, content).root();
    const violations: string[] = [];
    for (const node of root.findAll({ rule: { kind: 'switch_statement' } })) {
        violations.push(`a switch statement at line ${node.range().start.line + 1}`);
    }
    for (const node of root.findAll({ rule: { kind: 'member_expression' } })) {
        if (node.field('object')?.text() === 'StepKey') {
            violations.push(`a StepKey member access at line ${node.range().start.line + 1}`);
        }
    }
    for (const node of root.findAll({ rule: { kind: 'binary_expression' } })) {
        const operator = node.field('operator')?.text();
        if (operator !== undefined && EQUALITY_OPERATORS.has(operator) && node.text().includes('.getStep()')) {
            violations.push(`a step-key equality test at line ${node.range().start.line + 1}`);
        }
    }

    return violations;
};

describe('step-graph neutrality', () => {
    it.each(STEP_AGNOSTIC_FILES)('keeps %s free of step-key branching', (path) => {
        const content = readFileSync(path, 'utf-8');

        expect(violationsOf(content)).toEqual([]);
    });

    it('flags the branching patterns the check exists for', () => {
        const offending = [
            'switch (item.getStep()) { case 1: break; }',
            'case StepKey.Vad:',
            'if (step === StepKey.Asr) return;',
            'return item.getStep() === StepKey.Asr;',
        ];

        for (const source of offending) {
            expect(violationsOf(source)).not.toEqual([]);
        }
        expect(violationsOf('const runner = this.registry.getRunner(item.getStep());')).toEqual([]);
        expect(violationsOf('// switch (item.getStep()) and StepKey.Asr in a comment')).toEqual([]);
    });
});
