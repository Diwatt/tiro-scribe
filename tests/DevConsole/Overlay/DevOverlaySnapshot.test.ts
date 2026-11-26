/**
 * DevOverlaySnapshot tests: the value formatting the pill and the panel
 * render, over the three panel cases - idle, running and waiting.
 */

import {
    ActivityPhase,
    ActivityUnit,
    ActivityWait,
    DeviceMemory,
    DeviceState,
    PipelineActivitySnapshot,
    ThermalStatus,
    WaitReason,
    WaitingFor,
    Pace,
} from '@/Pipeline';
import { StepKey } from '@/Entity';
import { DevOverlaySnapshot } from '@/DevConsole/Overlay/DevOverlaySnapshot';
import { LiveSignals } from '@/DevConsole/Overlay/LiveSignals';
import { PhoneReading } from '@/DevConsole/Overlay/PhoneReading';

const deviceState = (): DeviceState =>
    new DeviceState(ThermalStatus.Nominal, 0.2, false, true, false, 0.87, new DeviceMemory(3_000_000_000, 8_000_000_000, false));

const snapshotOf = (activitySnapshot: PipelineActivitySnapshot, nbAsrSegments: number | null = null): DevOverlaySnapshot =>
    new DevOverlaySnapshot(activitySnapshot, nbAsrSegments, PhoneReading.fromDeviceState(activitySnapshot.lastDeviceState), null);

describe('DevOverlaySnapshot', () => {
    it('the idle case shows no unit, no wait and an unknown battery', () => {
        const snapshot = DevOverlaySnapshot.idle();

        expect(snapshot.getPhaseLabel()).toBe('idle');
        expect(snapshot.getUnitLabel()).toBeNull();
        expect(snapshot.getWaitLabel()).toBeNull();
        expect(snapshot.getPaceLabel()).toBeNull();
        expect(snapshot.getBatteryLabel()).toBe('? %');
        expect(snapshot.getThermalLabel()).toBe('unknown');
        expect(snapshot.getMemoryLabel()).toBeNull();
        expect(snapshot.getQueueLabel()).toBeNull();
        expect(snapshot.getCooldownRemainingMs(0)).toBeNull();
    });

    it('the running case formats the asr segment progression, the battery and the memory', () => {
        const activitySnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityUnit('enc-1', StepKey.Asr, 2),
            null,
            Pace.Normal,
            deviceState(),
            4,
        );
        const snapshot = snapshotOf(activitySnapshot, 8);

        expect(snapshot.getUnitLabel()).toBe('Asr 2/8');
        expect(snapshot.getPhaseLabel()).toBe('processing');
        expect(snapshot.getPaceLabel()).toBe('normal');
        expect(snapshot.getBatteryLabel()).toBe('87% ⚡');
        expect(snapshot.getThermalLabel()).toBe('nominal');
        expect(snapshot.getMemoryLabel()).toBe('2861 MB (last processing)');
        expect(snapshot.getCooldownRemainingMs(999_999)).toBeNull();
    });

    it('the vad unit formats as its stream position and the segmenting unit as its index', () => {
        const vadSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityUnit('enc-1', StepKey.Vad, 63_000),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );
        const segmentingSnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityUnit('enc-1', StepKey.Segmenting, 3),
            null,
            Pace.Gentle,
            deviceState(),
            1,
        );

        expect(snapshotOf(vadSnapshot).getUnitLabel()).toBe('Vad 63s');
        expect(snapshotOf(segmentingSnapshot).getUnitLabel()).toBe('Segmenting 3');
    });

    it('the waiting case formats the wait and its remaining cooldown', () => {
        const activitySnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Waiting,
            null,
            new ActivityWait(WaitReason.CooldownPause, null, 1000, 20_000),
            Pace.Gentle,
            deviceState(),
            2,
        );
        const snapshot = snapshotOf(activitySnapshot);

        expect(snapshot.getWaitLabel()).toBe('cooldown-pause');
        expect(snapshot.getUnitLabel()).toBeNull();
        expect(snapshot.getCooldownRemainingMs(11_000)).toBe(10_000);
        expect(snapshot.getCooldownRemainingMs(31_000)).toBe(0);
    });

    it('the charger wait carries no cooldown', () => {
        const chargingWait = new PipelineActivitySnapshot(
            ActivityPhase.Waiting,
            null,
            new ActivityWait(WaitReason.ChargingRequired, WaitingFor.Charging, 1000, null),
            Pace.Paused,
            deviceState(),
            0,
        );
        const snapshot = snapshotOf(chargingWait);

        expect(snapshot.getCooldownRemainingMs(999_999)).toBeNull();
        expect(snapshot.getWaitLabel()).toBe('charging-required');
        expect(snapshot.activity.wait?.waitingFor).toBe('charging');
    });

    it('a live push overwrites the battery and thermal readings without touching the memory label', () => {
        const activitySnapshot = new PipelineActivitySnapshot(
            ActivityPhase.Processing,
            new ActivityUnit('enc-1', StepKey.Vad, 1000),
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
