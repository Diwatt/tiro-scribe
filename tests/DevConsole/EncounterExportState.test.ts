import type { AppLogger } from '@/Core/AppLogger';
import type { EncounterExport } from '@/DevConsole/Export/EncounterExport';
import { EncounterExportResult } from '@/DevConsole/Export/Value/EncounterExportResult';
import { EncounterExportState } from '@/DevConsole/State/EncounterExportState';
import { NotificationKind } from '@/DevConsole/Value/ConsoleNotification';
import type { Encounter } from '@/Entity/Encounter';
import type { EncounterRepository } from '@/Repository/EncounterRepository';

jest.mock('expo-file-system', () => ({
    File: class {},
    Paths: { document: { uri: 'file:///data/user/0/com.tiroscribe.app/files/' } },
}));

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEncounter = (uuid: string): Encounter => ({ getUuid: () => uuid }) as unknown as Encounter;

const makeState = (encounterRepository: unknown, exporter: unknown): EncounterExportState =>
    new EncounterExportState(encounterRepository as EncounterRepository, exporter as EncounterExport, makeLogger());

describe(EncounterExportState, () => {
    it('exports the latest encounter and reports the written file', async () => {
        const encounter = makeEncounter('encounter-1');
        const exporter = { exportFor: jest.fn(async () => new EncounterExportResult('/x.json', 1, 2, 1)) };
        const state = makeState({ findLatest: jest.fn(async () => encounter) }, exporter);

        await state.exportLatest();

        expect(exporter.exportFor).toHaveBeenCalledWith([encounter]);
        const snapshot = state.state$.get();
        expect(snapshot.lastResult?.filePath).toBe('/x.json');
        expect(snapshot.notification?.kind).toBe(NotificationKind.Success);
        expect(snapshot.isLoading).toBe(false);
    });

    it('reports an error and never calls the exporter when no encounter exists', async () => {
        const exporter = { exportFor: jest.fn() };
        const state = makeState({ findLatest: jest.fn(async () => null) }, exporter);

        await state.exportLatest();

        expect(exporter.exportFor).not.toHaveBeenCalled();
        expect(state.state$.get().error).toBe('No encounter to export.');
        expect(state.state$.get().notification?.kind).toBe(NotificationKind.Error);
    });

    it('exports every encounter', async () => {
        const encounters = [makeEncounter('encounter-1'), makeEncounter('encounter-2')];
        const exporter = { exportFor: jest.fn(async () => new EncounterExportResult('/all.json', 2, 0, 0)) };
        const state = makeState({ listAll: jest.fn(async () => encounters) }, exporter);

        await state.exportAll();

        expect(exporter.exportFor).toHaveBeenCalledWith(encounters);
        expect(state.state$.get().lastResult?.nbEncounters).toBe(2);
    });

    it('exports the chosen encounter by uuid', async () => {
        const encounter = makeEncounter('encounter-7');
        const exporter = { exportFor: jest.fn(async () => new EncounterExportResult('/chosen.json', 1, 0, 0)) };
        const findOne = jest.fn(async () => encounter);
        const state = makeState({ findOne }, exporter);

        await state.exportEncounter('encounter-7');

        expect(findOne).toHaveBeenCalledWith({ uuid: 'encounter-7' });
        expect(exporter.exportFor).toHaveBeenCalledWith([encounter]);
        expect(state.state$.get().lastResult?.filePath).toBe('/chosen.json');
    });

    it('reports an error and never calls the exporter for an unknown uuid', async () => {
        const exporter = { exportFor: jest.fn() };
        const state = makeState({ findOne: jest.fn(async () => null) }, exporter);

        await state.exportEncounter('missing');

        expect(exporter.exportFor).not.toHaveBeenCalled();
        expect(state.state$.get().error).toBe('No encounter to export.');
    });

    it('reports a failed export without rethrowing', async () => {
        const exporter = {
            exportFor: jest.fn(async () => {
                throw new Error('disk full');
            }),
        };
        const state = makeState({ findLatest: jest.fn(async () => makeEncounter('encounter-1')) }, exporter);

        await state.exportLatest();

        const snapshot = state.state$.get();
        expect(snapshot.error).toContain('Export failed:');
        expect(snapshot.notification?.kind).toBe(NotificationKind.Error);
        expect(snapshot.isLoading).toBe(false);
    });
});
