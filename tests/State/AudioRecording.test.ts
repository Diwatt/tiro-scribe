jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { AppLogger } from '@/Core/AppLogger';
import type { EncounterRecorder } from '@/Service/EncounterRecorder';
import { AudioRecording } from '@/State/AudioRecording';

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

const recorderMock = {
    start: jest.fn(),
    getFilePath: jest.fn(),
    pause: jest.fn(),
    resume: jest.fn(),
    stop: jest.fn(),
    cleanup: jest.fn(),
};

const buildState = (): AudioRecording => new AudioRecording(recorderMock as unknown as EncounterRecorder, mockLogger);

describe('AudioRecording', () => {
    describe('isSessionOpen$', () => {
        it('is closed on a fresh state', () => {
            const state = buildState();

            expect(state.isSessionOpen$.get()).toBe(false);
        });

        it('opens once the capture started', async () => {
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();

            await state.start();

            expect(state.isSessionOpen$.get()).toBe(true);
        });

        it('stays open while the capture is paused', async () => {
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            recorderMock.pause.mockResolvedValue(undefined);
            const state = buildState();
            await state.start();

            await state.pause();

            expect(state.isSessionOpen$.get()).toBe(true);
        });

        it('stays open after a resume', async () => {
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            recorderMock.pause.mockResolvedValue(undefined);
            recorderMock.resume.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();
            await state.start();
            await state.pause();

            await state.resume();

            expect(state.isSessionOpen$.get()).toBe(true);
        });

        it('closes on stop', async () => {
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            recorderMock.stop.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();
            await state.start();

            await state.stop();

            expect(state.isSessionOpen$.get()).toBe(false);
        });

        it('closes on stop from a paused session', async () => {
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            recorderMock.pause.mockResolvedValue(undefined);
            recorderMock.stop.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();
            await state.start();
            await state.pause();

            await state.stop();

            expect(state.isSessionOpen$.get()).toBe(false);
        });

        it('closes on cleanup', async () => {
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();
            await state.start();

            state.cleanup();

            expect(state.isSessionOpen$.get()).toBe(false);
        });
    });
});
