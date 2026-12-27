jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { AppLogger } from '@/Core/AppLogger';
import { RecordingPermissionException } from '@/Exception';
import type { EncounterRecorder } from '@/Service/EncounterRecorder';
import { AudioRecording } from '@/State/Encounter/AudioRecording';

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

const builtStates: AudioRecording[] = [];

const buildState = (): AudioRecording => {
    const state = new AudioRecording(recorderMock as unknown as EncounterRecorder, mockLogger);
    builtStates.push(state);

    return state;
};

describe('AudioRecording', () => {
    afterEach(() => {
        for (const state of builtStates) {
            state.cleanup();
        }
        builtStates.length = 0;
    });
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

    describe('start', () => {
        it('passes the chosen patient id to the recorder', async () => {
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();

            await state.start('patient-1');

            expect(recorderMock.start).toHaveBeenCalledWith('patient-1');
        });

        it('starts without a patient id when none is chosen', async () => {
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();

            await state.start();

            expect(recorderMock.start).toHaveBeenCalledWith(undefined);
        });

        it('flags a refused microphone permission', async () => {
            recorderMock.start.mockRejectedValue(new RecordingPermissionException());
            const state = buildState();

            await state.start();

            expect(state.isPermissionDenied.get()).toBe(true);
            expect(state.isSessionOpen$.get()).toBe(false);
        });

        it('does not flag a refused microphone for another start failure', async () => {
            recorderMock.start.mockRejectedValue(new Error('disk full'));
            const state = buildState();

            await state.start();

            expect(state.isPermissionDenied.get()).toBe(false);
        });

        it('clears a previous refusal before the next start', async () => {
            recorderMock.start.mockRejectedValueOnce(new RecordingPermissionException()).mockResolvedValueOnce('uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();
            await state.start();
            expect(state.isPermissionDenied.get()).toBe(true);

            await state.start();

            expect(state.isPermissionDenied.get()).toBe(false);
        });

        it('clears the refusal on cleanup', async () => {
            recorderMock.start.mockRejectedValue(new RecordingPermissionException());
            const state = buildState();
            await state.start();

            state.cleanup();

            expect(state.isPermissionDenied.get()).toBe(false);
        });
    });
});
