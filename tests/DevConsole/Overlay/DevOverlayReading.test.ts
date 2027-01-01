/**
 * DevOverlayReading tests: the value formatting the pill and the panel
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
    PipelineActivityReading,
    ThermalReading,
    PowerReading,
    ThermalStatus,
    WaitReason,
    ResumeCondition,
    Pace,
} from '@/Pipeline';
import { StepKey } from '@/Entity';
import { DevOverlayReading } from '@/DevConsole/Overlay/DevOverlayReading';
import { LivePhoneStatus } from '@/DevConsole/Overlay/LivePhoneStatus';
import { PhoneReading } from '@/DevConsole/Overlay/PhoneReading';
import { QueueOccupancy } from '@/DevConsole/Overlay/QueueOccupancy';

const deviceState = (): DeviceState =>
    new DeviceState(
        new ThermalReading(ThermalStatus.Nominal, 0.2, false),
        new PowerReading(true, false, 0.87),
        false,
        new DeviceMemory(3_000_000_000, 8_000_000_000, false, false),
    );

const readingOf = (
    activityReading: PipelineActivityReading,
    nbAsrSegments: number | null = null,
    queue: QueueOccupancy | null = null,
): DevOverlayReading =>
    new DevOverlayReading(activityReading, nbAsrSegments, PhoneReading.fromDeviceState(activityReading.lastDeviceState), queue);

describe('DevOverlayReading', () => {
    it('the idle case shows no job, no wait and an unknown battery', () => {
        const reading = DevOverlayReading.idle();

        expect(reading.getPhaseLabel()).toBe('idle');
        expect(reading.getJobLabel(0)).toBeNull();
        expect(reading.getWaitingLabel(0)).toBeNull();
        expect(reading.getLastJobLabel()).toBeNull();
        expect(reading.getPaceLabel()).toBeNull();
        expect(reading.getBatteryLabel()).toBe('? %');
        expect(reading.getThermalLabel()).toBe('unknown');
        expect(reading.getMemoryLabel()).toBeNull();
        expect(reading.getQueueLabel()).toBeNull();
        expect(reading.getCooldownRemainingMs(0)).toBeNull();
    });

    it('the running asr job names the step, the transcribed count and its elapsed time', () => {
        const activityReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Asr, 2, 60_000),
            null,
            Pace.Normal,
            deviceState(),
            4,
        );
        const reading = readingOf(activityReading, 8);

        expect(reading.getJobLabel(61_000)).toBe('Asr · 8 transcribed · 0:01');
        expect(reading.getPhaseLabel()).toBe('processing');
        expect(reading.getPaceLabel()).toBe('normal');
        expect(reading.getBatteryLabel()).toBe('87% ⚡');
        expect(reading.getThermalLabel()).toBe('nominal');
        expect(reading.getMemoryLabel()).toBe('2861 MB (last processing)');
        expect(reading.getCooldownRemainingMs(999_999)).toBeNull();
        expect(reading.getWaitingLabel(61_000)).toBeNull();
    });

    it('the asr job without a segment count still names the step and its elapsed time', () => {
        const activityReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Asr, 2, 60_000),
            null,
            Pace.Normal,
            deviceState(),
            4,
        );
        const reading = readingOf(activityReading, null);

        expect(reading.getJobLabel(125_000)).toBe('Asr · 1:05');
    });

    it('the vad unit formats as its stream position, the segmenting unit as the pass name', () => {
        const vadReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Vad, 63_000, 55_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );
        const segmentingReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.AsrSegmentPlanning, 3, 55_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );

        expect(readingOf(vadReading).getJobLabel(60_000)).toBe('Vad · 63s of stream · 0:05');
        expect(readingOf(segmentingReading).getJobLabel(60_000)).toBe('Segmenting · 0:05');
    });

    it('the attribution job names itself and an unknown step falls back on its raw key', () => {
        const attributionReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.SpeakerAttribution, 0, 1_000_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );
        const recordReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Record, 0, 1_000_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );

        expect(readingOf(attributionReading).getJobLabel(1_012_000)).toBe('Speaker attribution · 0:12');
        expect(readingOf(recordReading).getJobLabel(1_005_000)).toBe('record · 0:05');
    });

    it('the waiting case names the reason and the seconds left on the cooldown', () => {
        const activityReading = new PipelineActivityReading(
            ActivityPhase.Waiting,
            null,
            new ActivityWait(WaitReason.CooldownPause, null, 1000, 20_000),
            Pace.Gentle,
            deviceState(),
            2,
        );
        const reading = readingOf(activityReading);

        expect(reading.getWaitingLabel(11_000)).toBe('duty-cycle cooldown · 10s left');
        expect(reading.getWaitingLabel(31_000)).toBe('duty-cycle cooldown · 0s left');
        expect(reading.getJobLabel(11_000)).toBeNull();
        expect(reading.getCooldownRemainingMs(11_000)).toBe(10_000);
        expect(reading.getCooldownRemainingMs(31_000)).toBe(0);
    });

    it('the thermal wait names its headroom reason and the charger wait carries no countdown', () => {
        const thermalReading = new PipelineActivityReading(
            ActivityPhase.Waiting,
            null,
            new ActivityWait(WaitReason.ThermalHeadroomLow, ResumeCondition.DeviceCooled, 1000, 60_000),
            Pace.Gentle,
            deviceState(),
            2,
        );
        const chargingReading = new PipelineActivityReading(
            ActivityPhase.Waiting,
            null,
            new ActivityWait(WaitReason.ChargingRequired, ResumeCondition.ChargerConnected, 1000, null),
            Pace.Paused,
            deviceState(),
            0,
        );

        expect(readingOf(thermalReading).getWaitingLabel(31_000)).toBe('thermal headroom low · 30s left');
        expect(readingOf(chargingReading).getWaitingLabel(999_999)).toBe('waiting for charger');
        expect(readingOf(chargingReading).getCooldownRemainingMs(999_999)).toBeNull();
    });

    it('the last finished job reads as its step, its cost and its outcome', () => {
        const okReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Asr, 2, 60_000),
            null,
            Pace.Normal,
            deviceState(),
            4,
            new FinishedStepJob(StepKey.Asr, 19_800, true),
        );
        const failedReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Asr, 2, 60_000),
            null,
            Pace.Normal,
            deviceState(),
            4,
            new FinishedStepJob(StepKey.AsrSegmentPlanning, 21_000, false),
        );

        expect(readingOf(okReading).getLastJobLabel()).toBe('asr 19.8s ok');
        expect(readingOf(failedReading).getLastJobLabel()).toBe('asr-segment-planning 21.0s failed');
    });

    it('the queue counters read as words', () => {
        const activityReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Vad, 1000, 55_000),
            null,
            Pace.Normal,
            deviceState(),
            1,
        );
        const reading = readingOf(activityReading, null, new QueueOccupancy(1, 2, 0));

        expect(reading.getQueueLabel()).toBe('running 2 · pending 1 · failed 0');
    });

    it('a live push overwrites the battery and thermal readings without touching the memory label', () => {
        const activityReading = new PipelineActivityReading(
            ActivityPhase.Processing,
            new ActivityStepJob('enc-1', StepKey.Vad, 1000, 55_000),
            null,
            Pace.Normal,
            deviceState(),
            1,
        );
        const reading = new DevOverlayReading(
            activityReading,
            null,
            PhoneReading.fromDeviceState(activityReading.lastDeviceState).setLive(new LivePhoneStatus(0.42, false, ThermalStatus.Severe, 0.9)),
            null,
        );

        expect(reading.getBatteryLabel()).toBe('42%');
        expect(reading.getThermalLabel()).toBe('severe');
        expect(reading.getMemoryLabel()).toBe('2861 MB (last processing)');
    });
});
