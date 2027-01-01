import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { WaitingPace } from '@/Pipeline/Throttle/Pace/Value/WaitingPace';
import { Scheduler } from '@/Pipeline/Throttle/Postponement/Scheduler';
import { ResumeCondition } from '@/Pipeline/Throttle/Postponement/Value/ResumeCondition';
import { WaitReason } from '@/Pipeline/Throttle/Postponement/Value/WaitReason';
import { WaitTrigger } from '@/Pipeline/Throttle/Postponement/Value/WaitTrigger';
import {
    FakeDeviceStateReader,
    ManualClock,
    nominalState,
    roomyMemory,
} from '../ThrottleTestHarness';

const severeState = (): DeviceState =>
    new DeviceState(
        new ThermalReading(ThermalStatus.Severe, null, false),
        new PowerReading(false, false, 1.0),
        false,
        roomyMemory(),
    );

describe('Scheduler', () => {
    it('schedules the remaining cooldown as a plain delay with no resume condition', () => {
        const clock = new ManualClock();
        const scheduler = new Scheduler(new FakeDeviceStateReader(nominalState()), clock);

        const postponement = scheduler.scheduleCooldown(7000);

        expect(postponement.reason).toBe(WaitReason.CooldownPause);
        expect(postponement.resumeWhen).toBeNull();
        expect(postponement.delayMs).toBe(7000);
        expect(clock.getPendingSleeps().map((sleep) => sleep.durationMs)).toEqual([7000]);
    });

    it('schedules a resource retry on the fixed retry delay', () => {
        const clock = new ManualClock();
        const scheduler = new Scheduler(new FakeDeviceStateReader(nominalState()), clock);

        const postponement = scheduler.scheduleResourceRetry(WaitReason.MemoryInsufficient);

        expect(postponement.reason).toBe(WaitReason.MemoryInsufficient);
        expect(postponement.resumeWhen).toBeNull();
        expect(postponement.delayMs).toBe(Scheduler.RESOURCE_RETRY_DELAY_MS);
        expect(postponement.delayMs).toBe(5000);
    });

    it('schedules a charger wait on the battery event with no planned delay', async () => {
        const clock = new ManualClock();
        const signals = new FakeDeviceStateReader(nominalState());
        const scheduler = new Scheduler(signals, clock);
        const waitingPace = new WaitingPace(WaitReason.ChargingRequired, ResumeCondition.ChargerConnected);

        const postponement = scheduler.scheduleFor(waitingPace, nominalState(), 8000);
        expect(postponement.resumeWhen).toBe(ResumeCondition.ChargerConnected);
        expect(postponement.delayMs).toBeNull();
        expect(clock.getPendingSleeps()).toEqual([]);

        signals.plug();
        await expect(postponement.elapsed).resolves.toBe(WaitTrigger.Event);
    });

    it('schedules a state-change wait on the re-check delay', async () => {
        const clock = new ManualClock();
        const scheduler = new Scheduler(new FakeDeviceStateReader(nominalState()), clock);
        const waitingPace = new WaitingPace(WaitReason.WaitingForRecording, ResumeCondition.RecordingEnded);

        const postponement = scheduler.scheduleFor(waitingPace, nominalState(), 8000);

        expect(postponement.resumeWhen).toBe(ResumeCondition.RecordingEnded);
        expect(postponement.delayMs).toBe(Scheduler.STATE_CHANGE_RETRY_DELAY_MS);
        expect(clock.getPendingSleeps().map((sleep) => sleep.durationMs)).toEqual([30000]);
        clock.advance(30000);
        await expect(postponement.elapsed).resolves.toBe(WaitTrigger.Delay);
    });

    it('schedules a Nominal cooling wait on the probe delay alone, never subscribing', () => {
        const clock = new ManualClock();
        const signals = new FakeDeviceStateReader(nominalState());
        const scheduler = new Scheduler(signals, clock);
        const waitingPace = new WaitingPace(WaitReason.ThermalHeadroomLow, ResumeCondition.DeviceCooled);

        const postponement = scheduler.scheduleFor(waitingPace, nominalState(), 12000);

        expect(postponement.delayMs).toBe(12000);
        expect(clock.getPendingSleeps().map((sleep) => sleep.durationMs)).toEqual([12000]);
        expect(signals.getNbCoolingListeners()).toBe(0);
    });

    it('schedules an Unknown cooling wait on the probe delay alone too', () => {
        const clock = new ManualClock();
        const signals = new FakeDeviceStateReader(DeviceState.unknown());
        const scheduler = new Scheduler(signals, clock);
        const waitingPace = new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);

        scheduler.scheduleFor(waitingPace, DeviceState.unknown(), 8000);

        expect(signals.getNbCoolingListeners()).toBe(0);
    });

    it('races the native thermal event against the probe delay on a warm plateau', async () => {
        const clock = new ManualClock();
        const signals = new FakeDeviceStateReader(severeState());
        const scheduler = new Scheduler(signals, clock);
        const waitingPace = new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);

        const postponement = scheduler.scheduleFor(waitingPace, severeState(), 8000);
        expect(signals.getNbCoolingListeners()).toBe(1);

        signals.emitThermalDrop(ThermalStatus.Nominal);
        await expect(postponement.elapsed).resolves.toBe(WaitTrigger.Event);
        expect(signals.getNbCoolingListeners()).toBe(0);
    });

    it('resolves the cooling race on the delay when the probe expires first, unsubscribing the listener', async () => {
        const clock = new ManualClock();
        const signals = new FakeDeviceStateReader(severeState());
        const scheduler = new Scheduler(signals, clock);
        const waitingPace = new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);

        const postponement = scheduler.scheduleFor(waitingPace, severeState(), 8000);
        clock.advance(8000);

        await expect(postponement.elapsed).resolves.toBe(WaitTrigger.Delay);
        expect(signals.getNbCoolingListeners()).toBe(0);
    });
});
