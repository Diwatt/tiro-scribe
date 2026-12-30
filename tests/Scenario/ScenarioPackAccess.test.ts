jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

const mockDirs = { SDCardDir: '' };

jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: {
        fs: {
            dirs: {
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
import { ScenarioIngestJournal } from '@/Scenario/ScenarioIngestJournal';
import { ScenarioPackLocation } from '@/Scenario/ScenarioPackLocation';
import { ScenarioPackReader } from '@/Scenario/ScenarioPackReader';
import { ScenarioPack } from '@/Scenario/Value/ScenarioPack';

const EXTERNAL_DIRECTORY = '/storage/emulated/0/Android/data/com.tiroscribe.app/files';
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

const journalFile = (): File => new File(Paths.document, ScenarioIngestJournal.FILE_NAME);

beforeEach(() => {
    mockDirs.SDCardDir = EXTERNAL_DIRECTORY;
    const file = journalFile();
    if (file.exists) {
        file.delete();
    }
});

describe('ScenarioPackLocation', () => {
    it('resolves the scenario directory inside the external files directory', () => {
        expect(new ScenarioPackLocation().getDirectoryPath()).toBe(`${EXTERNAL_DIRECTORY}/scenario`);
    });

    it('returns null when the device exposes no external app storage', () => {
        mockDirs.SDCardDir = '';

        expect(new ScenarioPackLocation().getDirectoryPath()).toBeNull();
    });

    it('resolves a pack file relative to the scenario directory', () => {
        expect(new ScenarioPackLocation().getFilePath('guest-1/s1.wav')).toBe(
            `${EXTERNAL_DIRECTORY}/scenario/guest-1/s1.wav`,
        );
    });

    it('throws a ScenarioException when no external storage is available', () => {
        mockDirs.SDCardDir = '';

        expect(() => new ScenarioPackLocation().getFilePath('manifest.json')).toThrow(ScenarioException);
    });
});

describe('ScenarioPackReader', () => {
    const reader = (): ScenarioPackReader => new ScenarioPackReader(new ScenarioPackLocation());

    it('returns null when no manifest is pushed', async () => {
        await expect(reader().read()).resolves.toBeNull();
    });

    it('returns null when the external storage is unavailable', async () => {
        mockDirs.SDCardDir = '';

        await expect(reader().read()).resolves.toBeNull();
    });

    it('reads and validates the pushed manifest', async () => {
        writeFile(`${EXTERNAL_DIRECTORY}/scenario/manifest.json`, JSON.stringify(MANIFEST));

        const pack = await reader().read();

        expect(pack).toBeInstanceOf(ScenarioPack);
        expect(pack?.guests[0]?.sessions[0]?.id).toBe('g1-s1');
    });

    it('rejects a manifest that is not valid JSON', async () => {
        writeFile(`${EXTERNAL_DIRECTORY}/scenario/manifest.json`, 'not json');

        await expect(reader().read()).rejects.toThrow(ScenarioException);
    });
});

describe('ScenarioIngestJournal', () => {
    it('reads an empty journal when the file does not exist yet', async () => {
        const journal = new ScenarioIngestJournal(makeLogger());

        await expect(journal.read()).resolves.toEqual(new Set());
    });

    it('persists the ingested session ids across instances', async () => {
        const first = new ScenarioIngestJournal(makeLogger());
        await first.add('g1-s1');
        await first.add('g1-s2');

        const second = new ScenarioIngestJournal(makeLogger());
        const ids = await second.read();

        expect([...ids].sort()).toEqual(['g1-s1', 'g1-s2']);
    });

    it('never duplicates an id already recorded', async () => {
        const journal = new ScenarioIngestJournal(makeLogger());
        await journal.add('g1-s1');
        await journal.add('g1-s1');

        await expect(journal.read()).resolves.toEqual(new Set(['g1-s1']));
    });

    it('erases the journal file and forgets the ids on clear', async () => {
        const journal = new ScenarioIngestJournal(makeLogger());
        await journal.add('g1-s1');

        await journal.clear();

        await expect(journal.read()).resolves.toEqual(new Set());
        expect(journalFile().exists).toBe(false);
        const reloaded = new ScenarioIngestJournal(makeLogger());
        await expect(reloaded.read()).resolves.toEqual(new Set());
    });

    it('starts empty when the journal file is corrupted', async () => {
        writeFile(`${Paths.document.uri.replace('file://', '')}${ScenarioIngestJournal.FILE_NAME}`, '{oops');

        const journal = new ScenarioIngestJournal(makeLogger());

        await expect(journal.read()).resolves.toEqual(new Set());
    });
});
