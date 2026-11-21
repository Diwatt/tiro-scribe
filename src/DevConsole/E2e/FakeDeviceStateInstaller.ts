import type { AppLogger } from '@/Core/AppLogger';
import { type ClassType, Container } from '@/Core/Container';
import type { DeviceStateReader } from '@/Pipeline';
import { ComputeBudget, PipelineLifecycle, PipelineWorker, SystemDeviceStateReader } from '@/Pipeline';
import { EncounterRecorder } from '@/Service';
import { HomeState } from '@/State/HomeState';
import { E2eScenarioException } from '../Exception/E2eScenarioException';
import { FakeDeviceStateReader } from './FakeDeviceStateReader';

/**
 * Swaps the container's {@link SystemDeviceStateReader} for a {@link FakeDeviceStateReader} and back. The pipeline
 * is stopped, every singleton holding the reader is rebuilt, then the pipeline restarts.
 */
export class FakeDeviceStateInstaller {
    private static readonly READER_DEPENDENTS: readonly ClassType<unknown>[] = [
        ComputeBudget,
        PipelineWorker,
        PipelineLifecycle,
        HomeState,
        EncounterRecorder,
    ];

    private fakeReader: FakeDeviceStateReader | null = null;
    private realReader: DeviceStateReader | null = null;

    public constructor(private readonly logger: AppLogger) {}

    /** @throws {E2eScenarioException} When a fake is already installed. */
    public async install(): Promise<FakeDeviceStateReader> {
        if (this.fakeReader != null) {
            throw new E2eScenarioException('A fake device state reader is already installed', 'FAKE_ALREADY_INSTALLED');
        }
        await Container.get(PipelineLifecycle).stop();

        const realReader = Container.get(SystemDeviceStateReader);
        const fakeReader = new FakeDeviceStateReader(realReader);
        this.fakeReader = fakeReader;
        this.realReader = realReader;
        FakeDeviceStateInstaller.registerReader(fakeReader);
        this.logger.info('[FakeDeviceStateInstaller] fake device state installed');

        Container.get(PipelineLifecycle).start();

        return fakeReader;
    }

    /** No-op when nothing is installed. */
    public async uninstall(): Promise<void> {
        const realReader = this.realReader;
        if (this.fakeReader == null || realReader == null) {
            return;
        }
        await Container.get(PipelineLifecycle).stop();

        this.fakeReader = null;
        this.realReader = null;
        FakeDeviceStateInstaller.registerReader(realReader);
        this.logger.info('[FakeDeviceStateInstaller] real device state restored');

        Container.get(PipelineLifecycle).start();
    }

    /** Installs the fake for the duration of `action` and always uninstalls it. */
    public async runWithFake<TResult>(action: (fake: FakeDeviceStateReader) => Promise<TResult>): Promise<TResult> {
        const fake = await this.install();
        try {
            return await action(fake);
        } finally {
            await this.uninstall();
        }
    }

    private static registerReader(reader: DeviceStateReader): void {
        Container.register(SystemDeviceStateReader, () => reader as unknown as SystemDeviceStateReader);
        for (const dependent of FakeDeviceStateInstaller.READER_DEPENDENTS) {
            Container.renew(dependent);
        }
    }
}
