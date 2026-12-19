/**
 * DevOverlaySnapshot tests: the value formatting the pill and the panel
 * render, over the panel cases - idle, running (asr, vad, segmenting,
 * attribution, an unnamed step), waiting and the last finished job.
 */

import {
    ActivityPhase,
    ActivityStepJob,
    ActivityWait,
    DeviceMemory,
    DeviceState,
    FinishedStepJob,
    PipelineActivitySnapshot,
    ThermalStatus,
    WaitReason,
    ResumeCondition,
    Pace,
} from '@/Pipeline';
import { StepKey } from '@/Entity';
import { DevOverlaySnapshot } from '@/DevConsole/Overlay/DevOverlaySnapshot';
import { LiveSignals } from '@/DevConsole/Overlay/LiveSignals';
import { PhoneReading } from '@/DevConsole/Overlay/PhoneReading';
import { QueueCounts } from '@/DevConsole/Overlay/QueueCounts';

const deviceState = (): DeviceState =>
    new DeviceState(ThermalStatus.Nominal, 0.2, false, false, true, false, 0.87, new DeviceMemory(3_000_000_000, 8_000_000_000, false, false));

const snapshotOf = (
    activitySnapshot: PipelineActivitySnapshot,
    nbAsrSegments: number | null = null,
    queue: QueueCounts | null = null,
): DevOverlaySnapshot =>
    new DevOverlaySnapshot(activitySnapshot, nbAsrSegments, PhoneReading.fromDeviceState(activitySnapshot.lastDeviceState), queue);

describe('DevOverlaySnapshot', () => {
    it('the idle case shows no job, no wait and an unknown battery', () => {
        const snapshot = DevOverlaySnapshot.idle();

        expect(snapshot.getPhaseLabel()).toBe('idle');
        expect(snapshot.getJobLabel(0)).toBeNull();
        expect(snapshot.getWaitingLabel(0)).toBeNull();
        expect(snapshot.getLastJobLabel()).toBeNull();
        expect(snapshot.getPaceLabel()).toBeNull();
        expect(snapshot.getBatteryLabel()).toBe('? %');
        expect(snapshot.getThermalLabel()).toBe('unknown');
        expect(snapshot.getMemoryLabel()).toBeNull();
        expect(snapshot.getQueueLabel()).toBeNull();
        expect(snapshot.getCooldownRemainingMs(0)).toBeNull();
    });

    it('the running asr job names the step, the transcribed count and its elapsed time', () => {
        const activitySnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Asr, 2, 60_000),
            null,
            Pace.Normal,
            deviceState(),
            4,
        );
        const snapshot = snapshotOf(activitySnapshot, 8);

        expect(snapshot.getJobLabel(61_000)).toBe('Asr · 8 transcribed · 0:01');
        expect(snapshot.getPhaseLabel()).toBe('processing');
        expect(snapshot.getPaceLabel()).toBe('normal');
        expect(snapshot.getBatteryLabel()).toBe('87% ⚡');
        expect(snapshot.getThermalLabel()).toBe('nominal');
        expect(snapshot.getMemoryLabel()).toBe('2861 MB (last processing)');
        expect(snapshot.getCooldownRemainingMs(999_999)).toBeNull();
        expect(snapshot.getWaitingLabel(61_000)).toBeNull();
    });

    it('the asr job without a segment count still names the step and its elapsed time', () => {
        const activitySnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Asr, 2, 60_000),
            null,
            Pace.Normal,
            deviceState(),
            4,
        );
        const snapshot = snapshotOf(activitySnapshot, null);

        expect(snapshot.getJobLabel(125_000)).toBe('Asr · 1:05');
    });

    it('the vad unit formats as its stream position, the segmenting unit as the pass name', () => {
        const vadSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Vad, 63_000, 55_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );
        const segmentingSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Segmenting, 3, 55_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );

        expect(snapshotOf(vadSnapshot).getJobLabel(60_000)).toBe('Vad · 63s of stream · 0:05');
        expect(snapshotOf(segmentingSnapshot).getJobLabel(60_000)).toBe('Segmenting · 0:05');
    });

    it('the attribution job names itself and an unknown step falls back on its raw key', () => {
        const attributionSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.SpeakerAttribution, 0, 1_000_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );
        const recordSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Record, 0, 1_000_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );

        expect(snapshotOf(attributionSnapshot).getJobLabel(1_012_000)).toBe('Speaker attribution · 0:12');
        expect(snapshotOf(recordSnapshot).getJobLabel(1_005_000)).toBe('record · 0:05');
    });

    it('the waiting case names the reason and the seconds left on the cooldown', () => {
        const activitySnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Waiting,
            null,
            new ActivityWait(WaitReason.CooldownPause, null, 1000, 20_000),
            Pace.Gentle,
            deviceState(),
            2,
        );
        const snapshot = snapshotOf(activitySnapshot);

        expect(snapshot.getWaitingLabel(11_000)).toBe('duty-cycle cooldown · 10s left');
        expect(snapshot.getWaitingLabel(31_000)).toBe('duty-cycle cooldown · 0s left');
        expect(snapshot.getJobLabel(11_000)).toBeNull();
        expect(snapshot.getCooldownRemainingMs(11_000)).toBe(10_000);
        expect(snapshot.getCooldownRemainingMs(31_000)).toBe(0);
    });

    it('the thermal wait names its headroom reason and the charger wait carries no countdown', () => {
        const thermalSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Waiting,
            null,
            new ActivityWait(WaitReason.ThermalHeadroomLow, ResumeCondition.DeviceCooled, 1000, 60_000),
            Pace.Gentle,
            deviceState(),
            2,
        );
        const chargingSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Waiting,
            null,
            new ActivityWait(WaitReason.ChargingRequired, ResumeCondition.ChargerConnected, 1000, null),
            Pace.Paused,
            deviceState(),
            0,
        );

        expect(snapshotOf(thermalSnapshot).getWaitingLabel(31_000)).toBe('thermal headroom low · 30s left');
        expect(snapshotOf(chargingSnapshot).getWaitingLabel(999_999)).toBe('waiting for charger');
        expect(snapshotOf(chargingSnapshot).getCooldownRemainingMs(999_999)).toBeNull();
    });

    it('the last finished job reads as its step, its cost and its outcome', () => {
        const okSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Asr, 2, 60_000),
            null,
            Pace.Normal,
            deviceState(),
            4,
            new FinishedStepJob(StepKey.Asr, 19_800, true),
        );
        const failedSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Asr, 2, 60_000),
            null,
            Pace.Normal,
            deviceState(),
            4,
            new FinishedStepJob(StepKey.Segmenting, 21_000, false),
        );

        expect(snapshotOf(okSnapshot).getLastJobLabel()).toBe('asr 19.8s ok');
        expect(snapshotOf(failedSnapshot).getLastJobLabel()).toBe('segmenting 21.0s failed');
    });

    it('the queue counters read as words', () => {
        const activitySnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Vad, 1000, 55_000),
            null,
            Pace.Normal,
            deviceState(),
            1,
        );
        const snapshot = snapshotOf(activitySnapshot, null, new QueueCounts(1, 2, 0));

        expect(snapshot.getQueueLabel()).toBe('running 2 · pending 1 · failed 0');
    });

    it('a live push overwrites the battery and thermal readings without touching the memory label', () => {
        const activitySnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Vad, 1000, 55_000),
            null,
            Pace.Normal,
            deviceState(),
            1,
        );
        const snapshot = new DevOverlaySnapshot(
            activitySnapshot,
            null,
            PhoneReading.fromDeviceState(activitySnapshot.lastDeviceState).setLive(new LiveSignals(0.42, false, ThermalStatus.Severe, 0.9)),
            null,
        );

        expect(snapshot.getBatteryLabel()).toBe('42%');
        expect(snapshot.getThermalLabel()).toBe('severe');
        expect(snapshot.getMemoryLabel()).toBe('2861 MB (last processing)');
    });
});
