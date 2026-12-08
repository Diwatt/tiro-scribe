jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { AudioEncryptionResult } from '@/DevConsole/Value/AudioEncryptionResult';
import { NotificationKind } from '@/DevConsole/Value/ConsoleNotification';
import { FileStat } from '@/DevConsole/Value/FileStat';
import { ScannedAudioFile } from '@/DevConsole/Value/ScannedAudioFile';
import { AudioIngestException } from '@/DevConsole/Exception/AudioIngestException';
import { FixtureException } from '@/DevConsole/Exception/FixtureException';
import { FixtureIngestState } from '@/DevConsole/State/FixtureIngestState';

const SOURCE_DIRECTORY = '/documents/raw';
const ENCRYPTED_PATH = '/documents/fixture_abc123.dat';

const createDependencies = () => ({
    scanner: { scan: jest.fn() },
    encryptor: { encrypt: jest.fn(), encryptAll: jest.fn() },
    encounterSeeder: { seed: jest.fn() },
    therapistRepository: { findCurrent: jest.fn() },
    logger: { error: jest.fn() },
});

type Dependencies = ReturnType<typeof createDependencies>;

const createState = (dependencies: Dependencies): FixtureIngestState =>
    new FixtureIngestState(
        dependencies.scanner as never,
        dependencies.encryptor as never,
        dependencies.encounterSeeder as never,
        dependencies.therapistRepository as never,
        dependencies.logger as never,
    );

const createEncryptionResult = (sourcePath: string, encryptedPath: string): AudioEncryptionResult =>
    new AudioEncryptionResult(new FileStat(sourcePath, 32_000), new FileStat(encryptedPath, 32_100), 1_000);

describe('FixtureIngestState', () => {
    let dependencies: Dependencies;

    beforeEach(() => {
        dependencies = createDependencies();
    });

    describe('getFirstUnencryptedPath', () => {
        it('returns the first file without an encrypted copy', () => {
            const state = createState(dependencies);
            state.state$.files.set([
                new ScannedAudioFile('a.wav', '/a.wav', 1, '/a.dat', 1),
                new ScannedAudioFile('b.wav', '/b.wav', 2, null, null),
            ]);

            expect(state.getFirstUnencryptedPath()).toBe('/b.wav');
        });

        it('returns an empty string when every file is encrypted', () => {
            const state = createState(dependencies);
            state.state$.files.set([new ScannedAudioFile('a.wav', '/a.wav', 1, '/a.dat', 1)]);

            expect(state.getFirstUnencryptedPath()).toBe('');
        });
    });

    describe('setSourceDirectory', () => {
        it('stores the directory and clears the previous error', () => {
            const state = createState(dependencies);
            state.state$.error.set('old error');

            state.setSourceDirectory(SOURCE_DIRECTORY);

            expect(state.state$.sourceDirectory.get()).toBe(SOURCE_DIRECTORY);
            expect(state.state$.error.get()).toBeNull();
        });
    });

    describe('scanSourceDirectory', () => {
        it('clears the file list without scanning when the directory is empty', async () => {
            const state = createState(dependencies);
            state.state$.files.set([new ScannedAudioFile('a.wav', '/a.wav', 1, null, null)]);

            await state.scanSourceDirectory();

            expect(dependencies.scanner.scan).not.toHaveBeenCalled();
            expect(state.state$.files.get()).toEqual([]);
        });

        it('stores the scanned files', async () => {
            const state = createState(dependencies);
            const scannedFile = new ScannedAudioFile('a.wav', `${SOURCE_DIRECTORY}/a.wav`, 1, null, null);
            dependencies.scanner.scan.mockResolvedValueOnce([scannedFile]);
            state.setSourceDirectory(SOURCE_DIRECTORY);

            await state.scanSourceDirectory();

            expect(dependencies.scanner.scan).toHaveBeenCalledWith(SOURCE_DIRECTORY);
            expect(state.state$.files.get()).toEqual([scannedFile]);
            expect(state.state$.isLoading.get()).toBe(false);
        });

        it('reports a scan failure in the state without rethrowing', async () => {
            const state = createState(dependencies);
            dependencies.scanner.scan.mockRejectedValueOnce(new Error('permission denied'));
            state.setSourceDirectory(SOURCE_DIRECTORY);

            await state.scanSourceDirectory();

            expect(state.state$.error.get()).toBe('Scan failed: permission denied');
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Error);
            expect(state.state$.isLoading.get()).toBe(false);
        });
    });

    describe('encryptFile', () => {
        it('stores the result, notifies success and marks the file as encrypted', async () => {
            const state = createState(dependencies);
            state.state$.files.set([new ScannedAudioFile('a.wav', '/a.wav', 1, null, null)]);
            const result = createEncryptionResult('/a.wav', ENCRYPTED_PATH);
            dependencies.encryptor.encrypt.mockResolvedValueOnce(result);

            await state.encryptFile('/a.wav');

            expect(state.state$.lastEncryption.get()).toBe(result);
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Success);
            const [file] = state.state$.files.get();
            expect(file.isEncrypted()).toBe(true);
            expect(file.encryptedPath).toBe(ENCRYPTED_PATH);
            expect(file.durationMs).toBe(1_000);
        });

        it('leaves the other files untouched', async () => {
            const state = createState(dependencies);
            const otherFile = new ScannedAudioFile('b.wav', '/b.wav', 2, null, null);
            state.state$.files.set([new ScannedAudioFile('a.wav', '/a.wav', 1, null, null), otherFile]);
            dependencies.encryptor.encrypt.mockResolvedValueOnce(createEncryptionResult('/a.wav', ENCRYPTED_PATH));

            await state.encryptFile('/a.wav');

            expect(state.state$.files.get()[1]).toBe(otherFile);
        });

        it('rethrows an AudioIngestException after reporting it', async () => {
            const state = createState(dependencies);
            const failure = new AudioIngestException('Input file not found: /a.wav', 'INPUT_FILE_MISSING');
            dependencies.encryptor.encrypt.mockRejectedValueOnce(failure);

            await expect(state.encryptFile('/a.wav')).rejects.toBe(failure);

            expect(state.state$.error.get()).toBe('Input file not found: /a.wav');
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Error);
            expect(state.state$.isLoading.get()).toBe(false);
        });

        it('wraps any other error in an AudioIngestException', async () => {
            const state = createState(dependencies);
            dependencies.encryptor.encrypt.mockRejectedValueOnce(new Error('disk full'));

            await expect(state.encryptFile('/a.wav')).rejects.toMatchObject({
                code: 'UNKNOWN_ERROR',
                message: 'disk full',
            });
        });
    });

    describe('encryptAllUnencrypted', () => {
        it('encrypts only the unencrypted files and keeps the last result', async () => {
            const state = createState(dependencies);
            state.state$.files.set([
                new ScannedAudioFile('a.wav', '/a.wav', 1, '/a.dat', 1),
                new ScannedAudioFile('b.wav', '/b.wav', 2, null, null),
            ]);
            const result = createEncryptionResult('/b.wav', ENCRYPTED_PATH);
            dependencies.encryptor.encryptAll.mockResolvedValueOnce([result]);

            await state.encryptAllUnencrypted();

            expect(dependencies.encryptor.encryptAll).toHaveBeenCalledWith(['/b.wav']);
            expect(state.state$.lastEncryption.get()).toBe(result);
            expect(state.state$.notification.get()?.message).toBe('1 file(s) encrypted');
            expect(state.state$.files.get().every((file) => file.isEncrypted())).toBe(true);
        });

        it('notifies nothing when there was nothing to encrypt', async () => {
            const state = createState(dependencies);
            dependencies.encryptor.encryptAll.mockResolvedValueOnce([]);

            await state.encryptAllUnencrypted();

            expect(state.state$.lastEncryption.get()).toBeNull();
            expect(state.state$.notification.get()).toBeNull();
        });
    });

    describe('seedEncounter', () => {
        it('seeds the encounter for the current therapist and notifies success', async () => {
            const state = createState(dependencies);
            dependencies.therapistRepository.findCurrent.mockResolvedValueOnce({ getUuid: () => 'therapist-uuid-1' });
            const seededEncounter = { getSummary: () => 'encounter=enc-1 patient=pat-1 queueItem=q-1' };
            dependencies.encounterSeeder.seed.mockResolvedValueOnce(seededEncounter);

            await state.seedEncounter(ENCRYPTED_PATH, 65_000);

            expect(dependencies.encounterSeeder.seed).toHaveBeenCalledWith('therapist-uuid-1', ENCRYPTED_PATH, 65_000);
            expect(state.state$.lastSeededEncounter.get()).toBe(seededEncounter);
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Success);
        });

        it('rejects with THERAPIST_NOT_FOUND when no therapist is persisted', async () => {
            const state = createState(dependencies);
            dependencies.therapistRepository.findCurrent.mockResolvedValueOnce(undefined);

            await expect(state.seedEncounter(ENCRYPTED_PATH, 65_000)).rejects.toMatchObject({
                code: 'THERAPIST_NOT_FOUND',
            });

            expect(dependencies.encounterSeeder.seed).not.toHaveBeenCalled();
            expect(state.state$.notification.get()?.kind).toBe(NotificationKind.Error);
        });

        it('wraps a non-fixture failure in a FixtureException', async () => {
            const state = createState(dependencies);
            dependencies.therapistRepository.findCurrent.mockResolvedValueOnce({ getUuid: () => 'therapist-uuid-1' });
            dependencies.encounterSeeder.seed.mockRejectedValueOnce(new Error('db is locked'));

            await expect(state.seedEncounter(ENCRYPTED_PATH, 65_000)).rejects.toMatchObject({
                code: 'FIXTURE_FAILED',
                message: 'db is locked',
            });

            expect(state.state$.error.get()).toBe('db is locked');
            expect(state.state$.isLoading.get()).toBe(false);
        });

        it('rethrows a FixtureException unchanged', async () => {
            const state = createState(dependencies);
            const failure = new FixtureException('Invalid duration', 'INVALID_DURATION');
            dependencies.therapistRepository.findCurrent.mockResolvedValueOnce({ getUuid: () => 'therapist-uuid-1' });
            dependencies.encounterSeeder.seed.mockRejectedValueOnce(failure);

            await expect(state.seedEncounter(ENCRYPTED_PATH, 0)).rejects.toBe(failure);
        });
    });

    describe('dismissNotification', () => {
        it('clears the notification', async () => {
            const state = createState(dependencies);
            dependencies.scanner.scan.mockRejectedValueOnce(new Error('permission denied'));
            state.setSourceDirectory(SOURCE_DIRECTORY);
            await state.scanSourceDirectory();

            state.dismissNotification();

            expect(state.state$.notification.get()).toBeNull();
        });
    });
});
