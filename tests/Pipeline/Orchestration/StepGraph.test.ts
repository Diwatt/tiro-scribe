/**
 * StepGraph tests: the declared graph is validated at construction —
 * duplicate keys, unknown dependencies and cycles all fail with an explicit
 * error — steps come back in dependency order, and the steps to reset on a
 * model-version change are computed from the declared dependencies, never
 * from a hand-written table.
 */

import { CursorUnit } from '@/Entity/CursorUnit';
import { StepKey } from '@/Entity/StepKey';
import { PipelineException } from '@/Exception';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import { FakeStep } from '../Step/StepTestHarness';

const graphOf = (spec: readonly [StepKey, readonly StepKey[]][]): FakeStep[] =>
    spec.map(([key, dependsOn]) => new FakeStep(key, dependsOn, CursorUnit.Ms));

describe('StepGraph', () => {
    it('rejects two steps on the same key', () => {
        const steps = [...graphOf([[StepKey.Vad, []], [StepKey.Vad, []]])];

        expect(() => new StepGraph(steps)).toThrow(PipelineException);
        expect(() => new StepGraph(steps)).toThrow('Two steps declare the same key');
    });

    it('rejects a dependency on a step no step declares', () => {
        const steps = graphOf([[StepKey.Windowing, [StepKey.Vad]]]);

        expect(() => new StepGraph(steps)).toThrow(PipelineException);
        expect(() => new StepGraph(steps)).toThrow('Step windowing depends on vad, which no step in the graph declares');
    });

    it('rejects a cycle with an explicit error naming the stuck steps', () => {
        const steps = graphOf([
            [StepKey.Vad, [StepKey.Windowing]],
            [StepKey.Windowing, [StepKey.Asr]],
            [StepKey.Asr, [StepKey.Vad]],
        ]);

        expect(() => new StepGraph(steps)).toThrow(PipelineException);
        expect(() => new StepGraph(steps)).toThrow('cycle');
    });

    it('rejects a step that depends on itself', () => {
        const steps = graphOf([[StepKey.Vad, [StepKey.Vad]]]);

        expect(() => new StepGraph(steps)).toThrow('cycle');
    });

    it('returns the steps in dependency order whatever the declaration order', () => {
        const graph = new StepGraph(
            graphOf([
                [StepKey.Asr, [StepKey.Windowing]],
                [StepKey.Vad, []],
                [StepKey.Windowing, [StepKey.Vad]],
            ]),
        );

        expect(graph.getSteps().map((step) => step.key)).toEqual([StepKey.Vad, StepKey.Windowing, StepKey.Asr]);
    });

    it('computes the steps to reset from the declared dependencies', () => {
        const graph = new StepGraph(
            graphOf([
                [StepKey.Vad, []],
                [StepKey.Windowing, [StepKey.Vad]],
                [StepKey.Asr, [StepKey.Windowing]],
                [StepKey.Prosody, []],
            ]),
        );

        expect(graph.computeStepsToReset(StepKey.Vad)).toEqual([StepKey.Vad, StepKey.Windowing, StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.Windowing)).toEqual([StepKey.Windowing, StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.Asr)).toEqual([StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.Prosody)).toEqual([StepKey.Prosody]);
    });

    it('returns the step of a registered key and nothing for an unregistered one', () => {
        const graph = new StepGraph(graphOf([[StepKey.Vad, []]]));

        expect(graph.getStep(StepKey.Vad)?.modelVersion).toBe('fake@1');
        expect(graph.getStep(StepKey.Asr)).toBeUndefined();
    });
});
