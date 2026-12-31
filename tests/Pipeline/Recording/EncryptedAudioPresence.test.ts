jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

jest.mock('expo-file-system', () => {
    const state = { existing: new Set<string>(), throwing: new Set<string>() };

    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            if (state.throwing.has(this.uri)) {
                throw new Error('unreadable');
            }

            return state.existing.has(this.uri);
        }
    }

    return { File: MockFile, __mockFileState: state };
});

import * as FileSystem from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { Encounter, QueueItem, StepKey } from '@/Entity';
import type { StepGraph } from '@/Pipeline';
import { EncryptedAudioPresence } from '@/Pipeline';

const mockFileState = (FileSystem as unknown as {
    __mockFileState: { existing: Set<string>; throwing: Set<string> };
}).__mockFileState;

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEncounter = (paths: string[]): Encounter => new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', encryptedAudioPaths: paths });

const makeStepGraph = (isAudioConsumed: boolean): StepGraph =>
    ({ isAudioConsumed: jest.fn(() => isAudioConsumed) }) as unknown as StepGraph;

const makePresence = (isAudioConsumed = true, logger = makeLogger()): EncryptedAudioPresence =>
    new EncryptedAudioPresence(logger, makeStepGraph(isAudioConsumed));

const ITEM = new QueueItem({ encounterId: 'enc-1', step: StepKey.Asr });

describe('EncryptedAudioPresence.hasAudioOnDisk', () => {
    beforeEach(() => {
        mockFileState.existing.clear();
        mockFileState.throwing.clear();
    });

    it('is false when the encounter carries no audio path', () => {
        expect(makePresence().hasAudioOnDisk(makeEncounter([]))).toBe(false);
    });

    it('is false once every encrypted file is gone', () => {
        expect(makePresence().hasAudioOnDisk(makeEncounter(['/documents/a.dat']))).toBe(false);
    });

    it('resolves a bare path as a file URI and finds the remaining audio', () => {
        mockFileState.existing.add('file:///documents/a.dat');

        expect(makePresence().hasAudioOnDisk(makeEncounter(['/documents/a.dat']))).toBe(true);
    });

    it('keeps an existing file:// path untouched', () => {
        mockFileState.existing.add('file:///documents/b.dat');

        expect(
            makePresence().hasAudioOnDisk(
                makeEncounter(['file:///documents/b.dat']),
            ),
        ).toBe(true);
    });

    it('is true while one of several paths remains on disk', () => {
        mockFileState.existing.add('file:///documents/second.dat');

        expect(
            makePresence().hasAudioOnDisk(
                makeEncounter(['/documents/first.dat', '/documents/second.dat']),
            ),
        ).toBe(true);
    });

    it('treats an unreadable file as present and logs it', () => {
        mockFileState.throwing.add('file:///documents/bad.dat');
        const logger = makeLogger();

        expect(
            makePresence(true, logger).hasAudioOnDisk(makeEncounter(['/documents/bad.dat'])),
        ).toBe(true);
        expect(logger.warn).toHaveBeenCalledWith('[EncryptedAudioPresence] audio presence unreadable', {
            message: 'unreadable',
        });
    });
});

describe('EncryptedAudioPresence.hasReadableAudio', () => {
    beforeEach(() => {
        mockFileState.existing.clear();
        mockFileState.throwing.clear();
    });

    it('is false when the encounter carries no audio path', () => {
        expect(makePresence().hasReadableAudio(makeEncounter([]))).toBe(false);
    });

    it('is false once an encrypted file is gone', () => {
        expect(makePresence().hasReadableAudio(makeEncounter(['/documents/a.dat']))).toBe(false);
    });

    it('needs every encrypted file on disk, not just the first', () => {
        mockFileState.existing.add('file:///documents/first.dat');

        expect(
            makePresence().hasReadableAudio(makeEncounter(['/documents/first.dat', '/documents/second.dat'])),
        ).toBe(false);
    });

    it('is true when every encrypted file is on disk', () => {
        mockFileState.existing.add('file:///documents/first.dat');
        mockFileState.existing.add('file:///documents/second.dat');

        expect(
            makePresence().hasReadableAudio(makeEncounter(['/documents/first.dat', '/documents/second.dat'])),
        ).toBe(true);
    });

    it('treats an unreadable file as not readable and logs it', () => {
        mockFileState.throwing.add('file:///documents/bad.dat');
        const logger = makeLogger();

        expect(makePresence(true, logger).hasReadableAudio(makeEncounter(['/documents/bad.dat']))).toBe(false);
        expect(logger.warn).toHaveBeenCalledWith('[EncryptedAudioPresence] audio presence unreadable', {
            message: 'unreadable',
        });
    });
});

describe('EncryptedAudioPresence.isAudioDestroyed', () => {
    beforeEach(() => {
        mockFileState.existing.clear();
        mockFileState.throwing.clear();
    });

    it('is true once every audio step is consumed and no file remains', () => {
        expect(makePresence(true).isAudioDestroyed(makeEncounter(['/documents/a.dat']), [ITEM])).toBe(true);
    });

    it('is false while an audio step still holds the file', () => {
        expect(makePresence(false).isAudioDestroyed(makeEncounter([]), [ITEM])).toBe(false);
    });

    it('is false while an encrypted file remains on disk', () => {
        mockFileState.existing.add('file:///documents/a.dat');

        expect(makePresence(true).isAudioDestroyed(makeEncounter(['/documents/a.dat']), [ITEM])).toBe(false);
    });
});
