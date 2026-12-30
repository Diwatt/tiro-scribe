jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, type: 'wifi' })),
    addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-intent-launcher', () => ({
    startActivityAsync: jest.fn(async () => undefined),
    ActivityAction: { VIEW: 'android.intent.action.VIEW' },
}));

import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import type { AppLogger } from '@/Core/AppLogger';
import { DevResetException } from '@/DevConsole/Exception/DevResetException';
import { DevDatabaseResetter } from '@/DevConsole/Reset/DevDatabaseResetter';
import { DevResetFilePurger } from '@/DevConsole/Reset/DevResetFilePurger';
import type { E2eScenarioState } from '@/DevConsole/State/E2eScenarioState';
import type { SyntheticMicrophoneState } from '@/DevConsole/State/SyntheticMicrophoneState';
import { ModelCache, PipelineActivity, PipelineLifecycle, PipelineWorker, StepJobThrottler } from '@/Pipeline';
import { StepByStepRunner } from '@/DevConsole/StepRun/StepByStepRunner';
import { StepRunState } from '@/DevConsole/State/StepRunState';
import { AppStartup } from '@/ViewModel/Start/AppStartup';
import type { VaultLifecycle } from '@/ViewModel/Start/VaultLifecycle';

const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;

const makeResetter = (options: { isScenarioRunning?: boolean; isSyntheticArmed?: boolean } = {}) => {
    const lifecycle = { stop: jest.fn(async () => undefined) };
    const syntheticMicrophone = {
        isArmed$: { get: () => options.isSyntheticArmed ?? false },
        uninstall: jest.fn(async () => undefined),
    };
    const e2eScenarioState = { isRunning: () => options.isScenarioRunning ?? false };
    const vaultLifecycle = { resetVaultFiles: jest.fn(async () => undefined) };
    const filePurger = { purge: jest.fn(async () => 3) };
    const reloadApp = jest.fn();
    const resetter = new DevDatabaseResetter(
        lifecycle as unknown as PipelineLifecycle,
        syntheticMicrophone as unknown as SyntheticMicrophoneState,
        e2eScenarioState as unknown as E2eScenarioState,
        vaultLifecycle as unknown as VaultLifecycle,
        filePurger as unknown as DevResetFilePurger,
        logger,
        reloadApp,
    );

    return { resetter, lifecycle, syntheticMicrophone, vaultLifecycle, filePurger, reloadApp };
};

describe('DevDatabaseResetter', () => {
    it('stops the pipeline, disarms the microphone, closes and resets the database, purges files, then renews', async () => {
        const closeSpy = jest.spyOn(Database, 'close').mockResolvedValue(undefined);
        const resetSpy = jest.spyOn(Database, 'reset').mockResolvedValue(undefined);
        const renewSpy = jest.spyOn(Container, 'renew').mockImplementation((() => undefined) as never);
        const { resetter, lifecycle, syntheticMicrophone, vaultLifecycle, filePurger, reloadApp } = makeResetter({
            isSyntheticArmed: true,
        });

        await expect(resetter.reset()).resolves.toBe(3);

        const orderOf = (mock: { mock: { invocationCallOrder: number[] } }) => mock.mock.invocationCallOrder[0] ?? -1;
        const stopOrder = orderOf(lifecycle.stop);
        const uninstallOrder = orderOf(syntheticMicrophone.uninstall);
        const closeOrder = orderOf(closeSpy);
        const resetOrder = orderOf(resetSpy);
        const vaultOrder = orderOf(vaultLifecycle.resetVaultFiles);
        const purgeOrder = orderOf(filePurger.purge);
        const renewOrder = orderOf(renewSpy);

        expect(stopOrder).toBeLessThan(uninstallOrder);
        expect(uninstallOrder).toBeLessThan(closeOrder);
        expect(closeOrder).toBeLessThan(resetOrder);
        expect(resetOrder).toBeLessThan(vaultOrder);
        expect(vaultOrder).toBeLessThan(purgeOrder);
        expect(purgeOrder).toBeLessThan(renewOrder);
        expect(renewSpy).toHaveBeenCalledWith(StepJobThrottler);
        expect(renewSpy).toHaveBeenCalledWith(PipelineWorker);
        expect(renewSpy).toHaveBeenCalledWith(StepByStepRunner);
        expect(renewSpy).toHaveBeenCalledWith(StepRunState);
        expect(renewSpy).toHaveBeenCalledWith(ModelCache);
        expect(renewSpy).toHaveBeenCalledWith(PipelineActivity);
        expect(renewSpy).toHaveBeenCalledWith(AppStartup);
        expect(reloadApp).toHaveBeenCalledTimes(1);
        expect(orderOf(reloadApp)).toBeGreaterThan(renewOrder);
    });

    it('skips the synthetic microphone uninstall when it is not armed', async () => {
        jest.spyOn(Database, 'close').mockResolvedValue(undefined);
        jest.spyOn(Database, 'reset').mockResolvedValue(undefined);
        jest.spyOn(Container, 'renew').mockImplementation((() => undefined) as never);
        const { resetter, syntheticMicrophone } = makeResetter();

        await resetter.reset();

        expect(syntheticMicrophone.uninstall).not.toHaveBeenCalled();
    });

    it('refuses while a scenario is running, without touching the pipeline', async () => {
        const { resetter, lifecycle, reloadApp } = makeResetter({ isScenarioRunning: true });

        await expect(resetter.reset()).rejects.toBeInstanceOf(DevResetException);
        await expect(resetter.reset()).rejects.toThrow('A scenario is running');
        expect(lifecycle.stop).not.toHaveBeenCalled();
        expect(reloadApp).not.toHaveBeenCalled();
    });

    it('Database.close purges the root entity manager', async () => {
        (Database as unknown as { rootEm: unknown }).rootEm = {};

        await Database.close();

        expect((Database as unknown as { rootEm: unknown }).rootEm).toBeNull();
    });
});

describe('DevResetFilePurger predicates', () => {
    it('targets generated .dat audio and export dumps, never the source .wav fixtures', () => {
        expect(DevResetFilePurger.isGeneratedAudioFileName('fixture_4f16d938.dat')).toBe(true);
        expect(DevResetFilePurger.isGeneratedAudioFileName('onboarding-close-16k.wav')).toBe(false);
        expect(DevResetFilePurger.isGeneratedAudioFileName('onboarding-far-16k.wav')).toBe(false);
        expect(DevResetFilePurger.isGeneratedAudioFileName('podcast_16k.wav')).toBe(false);
        expect(DevResetFilePurger.isGeneratedExportFileName('encounter-export-3-encounters-1.json')).toBe(true);
        expect(DevResetFilePurger.isGeneratedExportFileName('fixture_4f16d938.dat')).toBe(false);
    });
});
