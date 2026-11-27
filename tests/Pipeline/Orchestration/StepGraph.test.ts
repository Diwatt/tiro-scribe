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
        const steps = graphOf([[StepKey.Segmenting, [StepKey.Vad]]]);

        expect(() => new StepGraph(steps)).toThrow(PipelineException);
        expect(() => new StepGraph(steps)).toThrow('Step segmenting depends on vad, which no step in the graph declares');
    });

    it('rejects a cycle with an explicit error naming the stuck steps', () => {
        const steps = graphOf([
            [StepKey.Vad, [StepKey.Segmenting]],
            [StepKey.Segmenting, [StepKey.Asr]],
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
                [StepKey.Asr, [StepKey.Segmenting]],
                [StepKey.Vad, []],
                [StepKey.Segmenting, [StepKey.Vad]],
            ]),
        );

        expect(graph.getSteps().map((step) => step.key)).toEqual([StepKey.Vad, StepKey.Segmenting, StepKey.Asr]);
    });

    it('computes the steps to reset from the declared dependencies', () => {
        const graph = new StepGraph(
            graphOf([
                [StepKey.Vad, []],
                [StepKey.Segmenting, [StepKey.Vad]],
                [StepKey.Asr, [StepKey.Segmenting]],
                [StepKey.Prosody, []],
            ]),
        );

        expect(graph.computeStepsToReset(StepKey.Vad)).toEqual([StepKey.Vad, StepKey.Segmenting, StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.Segmenting)).toEqual([StepKey.Segmenting, StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.Asr)).toEqual([StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.Prosody)).toEqual([StepKey.Prosody]);
    });

    it('returns the step of a registered key and nothing for an unregistered one', () => {
        const graph = new StepGraph(graphOf([[StepKey.Vad, []]]));

        expect(graph.getStep(StepKey.Vad)?.modelVersion).toBe('fake@1');
        expect(graph.getStep(StepKey.Asr)).toBeUndefined();
    });

    describe('the shipped graph', () => {
        const shippedGraph = (): StepGraph =>
            new StepGraph(
                graphOf([
                    [StepKey.Vad, []],
                    [StepKey.Segmenting, [StepKey.Vad]],
                    [StepKey.Asr, [StepKey.Segmenting]],
                    [StepKey.SpeakerAttribution, [StepKey.Asr]],
                ]),
            );

        it('orders vad -> segmenting -> asr -> speaker-attribution whatever the declaration order', () => {
            const graph = new StepGraph(
                graphOf([
                    [StepKey.SpeakerAttribution, [StepKey.Asr]],
                    [StepKey.Vad, []],
                    [StepKey.Asr, [StepKey.Segmenting]],
                    [StepKey.Segmenting, [StepKey.Vad]],
                ]),
            );

            expect(graph.getSteps().map((step) => step.key)).toEqual([
                StepKey.Vad,
                StepKey.Segmenting,
                StepKey.Asr,
                StepKey.SpeakerAttribution,
            ]);
        });

        it('a speaker model change rewinds the attribution only: the asr output stays', () => {
            expect(shippedGraph().computeStepsToReset(StepKey.SpeakerAttribution)).toEqual([
                StepKey.SpeakerAttribution,
            ]);
        });

        it('an asr model change rewinds the attribution with it', () => {
            expect(shippedGraph().computeStepsToReset(StepKey.Asr)).toEqual([StepKey.Asr, StepKey.SpeakerAttribution]);
        });

        it('a vad change rewinds every downstream step', () => {
            expect(shippedGraph().computeStepsToReset(StepKey.Vad)).toEqual([
                StepKey.Vad,
                StepKey.Segmenting,
                StepKey.Asr,
                StepKey.SpeakerAttribution,
            ]);
        });
    });
});
