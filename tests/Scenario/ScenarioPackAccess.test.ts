jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

const mockDirs = { DocumentDir: '', SDCardDir: '' };

jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: {
        fs: {
            dirs: {
                get DocumentDir() {
                    return mockDirs.DocumentDir;
                },
                get SDCardDir() {
                    return mockDirs.SDCardDir;
                },
            },
        },
    },
}));

// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { File, Paths } from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { IngestJournal } from '@/Scenario/IngestJournal';
import { PackLocation } from '@/Scenario/PackLocation';
import { PackReader } from '@/Scenario/PackReader';
import { Pack } from '@/Scenario/Value/Pack';

const EXTERNAL_DIRECTORY = '/storage/emulated/0/Android/data/com.tiroscribe.app/files';
const DOCUMENTS_DIRECTORY = '/var/mobile/Containers/Data/Application/TEST/Documents';
const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const MANIFEST = {
    version: 1,
    packId: 'metamorphose',
    guests: [
        {
            id: 'guest-1',
            label: 'Invité 1',
            sessions: [
                { id: 'g1-s1', file: 'guest-1/s1.wav', recordedAt: '2026-01-05T09:00:00.000Z', durationSec: 1500 },
            ],
        },
    ],
};

const writeFile = (barePath: string, content: string): void => {
    const file = new File(`file://${barePath}`);
    file.parentDirectory.create({ intermediates: true, idempotent: true });
    file.write(content);
};

const journalFile = (): File => new File(Paths.document, IngestJournal.FILE_NAME);

beforeEach(() => {
    mockDirs.SDCardDir = EXTERNAL_DIRECTORY;
    mockDirs.DocumentDir = DOCUMENTS_DIRECTORY;
    const file = journalFile();
    if (file.exists) {
        file.delete();
    }
});

describe('PackLocation', () => {
    it('resolves the scenario directory inside the external files directory', () => {
        expect(new PackLocation().getDirectoryPath()).toBe(`${EXTERNAL_DIRECTORY}/scenario`);
    });

    it('falls back to the documents directory when the device exposes no external app storage', () => {
        mockDirs.SDCardDir = '';

        expect(new PackLocation().getDirectoryPath()).toBe(`${DOCUMENTS_DIRECTORY}/scenario`);
    });

    it('returns null when the device exposes neither storage directory', () => {
        mockDirs.SDCardDir = '';
        mockDirs.DocumentDir = '';

        expect(new PackLocation().getDirectoryPath()).toBeNull();
    });

    it('resolves a pack file relative to the scenario directory', () => {
        expect(new PackLocation().getFilePath('guest-1/s1.wav')).toBe(
            `${EXTERNAL_DIRECTORY}/scenario/guest-1/s1.wav`,
        );
    });

    it('resolves a pack file in the documents directory on iOS', () => {
        mockDirs.SDCardDir = '';

        expect(new PackLocation().getFilePath('guest-1/s1.wav')).toBe(
            `${DOCUMENTS_DIRECTORY}/scenario/guest-1/s1.wav`,
        );
    });

    it('throws a ScenarioException when no storage is available', () => {
        mockDirs.SDCardDir = '';
        mockDirs.DocumentDir = '';

        expect(() => new PackLocation().getFilePath('manifest.json')).toThrow(ScenarioException);
    });
});

describe('PackReader', () => {
    const reader = (): PackReader => new PackReader(new PackLocation());

    it('returns null when no manifest is pushed', async () => {
        await expect(reader().read()).resolves.toBeNull();
    });

    it('returns null when no storage is available', async () => {
        mockDirs.SDCardDir = '';
        mockDirs.DocumentDir = '';

        await expect(reader().read()).resolves.toBeNull();
    });

    it('reads and validates the pushed manifest', async () => {
        writeFile(`${EXTERNAL_DIRECTORY}/scenario/manifest.json`, JSON.stringify(MANIFEST));

        const pack = await reader().read();

        expect(pack).toBeInstanceOf(Pack);
        expect(pack?.guests[0]?.sessions[0]?.id).toBe('g1-s1');
    });

    it('rejects a manifest that is not valid JSON', async () => {
        writeFile(`${EXTERNAL_DIRECTORY}/scenario/manifest.json`, 'not json');

        await expect(reader().read()).rejects.toThrow(ScenarioException);
    });
});

describe('IngestJournal', () => {
    it('reads an empty journal when the file does not exist yet', async () => {
        const journal = new IngestJournal(makeLogger());

        await expect(journal.getSessionIds()).resolves.toEqual(new Set());
    });

    it('persists the ingested session ids across instances', async () => {
        const first = new IngestJournal(makeLogger());
        await first.add('g1-s1');
        await first.add('g1-s2');

        const second = new IngestJournal(makeLogger());
        const ids = await second.getSessionIds();

        expect([...ids].sort()).toEqual(['g1-s1', 'g1-s2']);
    });

    it('never duplicates an id already recorded', async () => {
        const journal = new IngestJournal(makeLogger());
        await journal.add('g1-s1');
        await journal.add('g1-s1');

        await expect(journal.getSessionIds()).resolves.toEqual(new Set(['g1-s1']));
    });

    it('erases the journal file and forgets the ids on clear', async () => {
        const journal = new IngestJournal(makeLogger());
        await journal.add('g1-s1');

        await journal.clear();

        await expect(journal.getSessionIds()).resolves.toEqual(new Set());
        expect(journalFile().exists).toBe(false);
        const reloaded = new IngestJournal(makeLogger());
        await expect(reloaded.getSessionIds()).resolves.toEqual(new Set());
    });

    it('starts empty when the journal file is corrupted', async () => {
        writeFile(`${Paths.document.uri.replace('file://', '')}${IngestJournal.FILE_NAME}`, '{oops');

        const journal = new IngestJournal(makeLogger());

        await expect(journal.getSessionIds()).resolves.toEqual(new Set());
    });
});
