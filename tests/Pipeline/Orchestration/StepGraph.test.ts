/**
 * StepGraph tests: the declared graph is validated at construction —
 * duplicate keys, unknown dependencies and cycles all fail with an explicit
 * error — steps come back in dependency order, and the steps to reset on a
 * model-version change are computed from the declared dependencies, never
 * from a hand-written table.
 */

import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineException } from '@/Exception';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import { FakeStep } from '../Step/StepTestHarness';

const graphOf = (spec: readonly [StepKey, readonly StepKey[]][]): FakeStep[] =>
    spec.map(([key, dependsOn]) => new FakeStep(key, dependsOn, CursorUnit.Ms));

const makeQueueItem = (step: StepKey, status: QueueItemStatus): QueueItem => {
    const item = QueueItem.createForStep('encounter-1', 'recordings/one.dat', step, CursorUnit.Ms, ExecutionMode.Background);
    item.setStatus(status);

    return item;
};

describe('StepGraph', () => {
    it('rejects two steps on the same key', () => {
        const steps = [...graphOf([[StepKey.Vad, []], [StepKey.Vad, []]])];

        expect(() => new StepGraph(steps)).toThrow(PipelineException);
        expect(() => new StepGraph(steps)).toThrow('Two steps declare the same key');
    });

    it('rejects a dependency on a step no step declares', () => {
        const steps = graphOf([[StepKey.AsrSegmentPlanning, [StepKey.Vad]]]);

        expect(() => new StepGraph(steps)).toThrow(PipelineException);
        expect(() => new StepGraph(steps)).toThrow('Step asr-segment-planning depends on vad, which no step in the graph declares');
    });

    it('rejects a cycle with an explicit error naming the stuck steps', () => {
        const steps = graphOf([
            [StepKey.Vad, [StepKey.AsrSegmentPlanning]],
            [StepKey.AsrSegmentPlanning, [StepKey.Asr]],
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
                [StepKey.Asr, [StepKey.AsrSegmentPlanning]],
                [StepKey.Vad, []],
                [StepKey.AsrSegmentPlanning, [StepKey.Vad]],
            ]),
        );

        expect(graph.getSteps().map((step) => step.key)).toEqual([StepKey.Vad, StepKey.AsrSegmentPlanning, StepKey.Asr]);
    });

    it('computes the steps to reset from the declared dependencies', () => {
        const graph = new StepGraph(
            graphOf([
                [StepKey.Vad, []],
                [StepKey.AsrSegmentPlanning, [StepKey.Vad]],
                [StepKey.Asr, [StepKey.AsrSegmentPlanning]],
                [StepKey.Prosody, []],
            ]),
        );

        expect(graph.computeStepsToReset(StepKey.Vad)).toEqual([StepKey.Vad, StepKey.AsrSegmentPlanning, StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.AsrSegmentPlanning)).toEqual([StepKey.AsrSegmentPlanning, StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.Asr)).toEqual([StepKey.Asr]);
        expect(graph.computeStepsToReset(StepKey.Prosody)).toEqual([StepKey.Prosody]);
    });

    it('returns the step of a registered key and nothing for an unregistered one', () => {
        const graph = new StepGraph(graphOf([[StepKey.Vad, []]]));

        expect(graph.getStep(StepKey.Vad)?.modelVersion).toBe('fake@1');
        expect(graph.getStep(StepKey.Asr)).toBeNull();
    });

    it('releases the audio once every audio step completed, whatever the summary does', () => {
        const vad = new FakeStep(StepKey.Vad, [], CursorUnit.Ms);
        vad.isAudioRequired = true;
        const summary = new FakeStep(StepKey.EncounterSummary, [StepKey.Vad], CursorUnit.BlockIndex);
        const graph = new StepGraph([vad, summary]);
        const items = [
            makeQueueItem(StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(StepKey.EncounterSummary, QueueItemStatus.Pending),
        ];

        expect(graph.isAudioConsumed(items)).toBe(true);
    });

    it('keeps the audio while an audio step is not completed', () => {
        const vad = new FakeStep(StepKey.Vad, [], CursorUnit.Ms);
        vad.isAudioRequired = true;
        const graph = new StepGraph([vad]);

        expect(graph.isAudioConsumed([makeQueueItem(StepKey.Vad, QueueItemStatus.Failed)])).toBe(false);
        expect(graph.isAudioConsumed([makeQueueItem(StepKey.Vad, QueueItemStatus.Pending)])).toBe(false);
    });

    it('keeps the audio when an audio step has no item yet', () => {
        const vad = new FakeStep(StepKey.Vad, [], CursorUnit.Ms);
        vad.isAudioRequired = true;
        const graph = new StepGraph([vad]);

        expect(graph.isAudioConsumed([makeQueueItem(StepKey.EncounterSummary, QueueItemStatus.Completed)])).toBe(
            false,
        );
    });

    it('releases the audio at once when the graph declares no audio step', () => {
        expect(new StepGraph(graphOf([[StepKey.AsrSegmentPlanning, []]])).isAudioConsumed([])).toBe(true);
    });

    describe('the shipped graph', () => {
        const shippedGraph = (): StepGraph =>
            new StepGraph(
                graphOf([
                    [StepKey.Vad, []],
                    [StepKey.AsrSegmentPlanning, [StepKey.Vad]],
                    [StepKey.Asr, [StepKey.AsrSegmentPlanning]],
                    [StepKey.SpeakerAttribution, [StepKey.Asr]],
                ]),
            );

        it('orders vad -> segmenting -> asr -> speaker-attribution whatever the declaration order', () => {
            const graph = new StepGraph(
                graphOf([
                    [StepKey.SpeakerAttribution, [StepKey.Asr]],
                    [StepKey.Vad, []],
                    [StepKey.Asr, [StepKey.AsrSegmentPlanning]],
                    [StepKey.AsrSegmentPlanning, [StepKey.Vad]],
                ]),
            );

            expect(graph.getSteps().map((step) => step.key)).toEqual([
                StepKey.Vad,
                StepKey.AsrSegmentPlanning,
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
                StepKey.AsrSegmentPlanning,
                StepKey.Asr,
                StepKey.SpeakerAttribution,
            ]);
        });
    });
});
