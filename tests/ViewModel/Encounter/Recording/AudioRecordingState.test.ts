jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { AppLogger } from '@/Core/AppLogger';
import { RecordingPermissionException } from '@/Exception';
import type { EncounterRecorder } from '@/Pipeline/Recording/EncounterRecorder';
import { AudioRecordingState } from '@/ViewModel/Encounter/Recording/AudioRecordingState';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

let voiceLevelListener: ((levelDbfs: number) => void) | null = null;

const recorderMock = {
    start: jest.fn(),
    getFilePath: jest.fn(),
    pause: jest.fn(),
    resume: jest.fn(),
    stop: jest.fn(),
    cleanup: jest.fn(),
    onVoiceLevel: jest.fn((listener: (levelDbfs: number) => void) => {
        voiceLevelListener = listener;

        return () => {
            voiceLevelListener = null;
        };
    }),
};

const builtStates: AudioRecordingState[] = [];

const buildState = (): AudioRecordingState => {
    const state = new AudioRecordingState(recorderMock as unknown as EncounterRecorder, mockLogger);
    builtStates.push(state);

    return state;
};

describe('AudioRecordingState', () => {
    afterEach(() => {
        for (const state of builtStates) {
            state.cleanup();
        }
        builtStates.length = 0;
        voiceLevelListener = null;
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

            expect(state.isPermissionDenied$.get()).toBe(true);
            expect(state.isSessionOpen$.get()).toBe(false);
        });

        it('does not flag a refused microphone for another start failure', async () => {
            recorderMock.start.mockRejectedValue(new Error('disk full'));
            const state = buildState();

            await state.start();

            expect(state.isPermissionDenied$.get()).toBe(false);
        });

        it('clears a previous refusal before the next start', async () => {
            recorderMock.start.mockRejectedValueOnce(new RecordingPermissionException()).mockResolvedValueOnce('uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            const state = buildState();
            await state.start();
            expect(state.isPermissionDenied$.get()).toBe(true);

            await state.start();

            expect(state.isPermissionDenied$.get()).toBe(false);
        });

        it('clears the refusal on cleanup', async () => {
            recorderMock.start.mockRejectedValue(new RecordingPermissionException());
            const state = buildState();
            await state.start();

            state.cleanup();

            expect(state.isPermissionDenied$.get()).toBe(false);
        });
    });

    describe('voice level', () => {
        let nowMs = 0;

        const feedSpeech = (dbfs: number, durationMs: number): void => {
            for (let elapsedMs = 0; elapsedMs <= durationMs; elapsedMs += 33) {
                nowMs += 33;
                voiceLevelListener?.(dbfs);
            }
        };

        beforeEach(() => {
            nowMs = 1_000_000;
            jest.spyOn(Date, 'now').mockImplementation(() => nowMs);
            recorderMock.start.mockResolvedValue('encounter-uuid');
            recorderMock.getFilePath.mockResolvedValue('/recordings/encounter.dat');
            recorderMock.pause.mockResolvedValue(undefined);
            recorderMock.resume.mockResolvedValue('/recordings/encounter.dat');
            recorderMock.stop.mockResolvedValue('/recordings/encounter.dat');
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        it('starts with the level unavailable', () => {
            const state = buildState();

            expect(state.voiceLevel$.get()).toBe(VoiceLevel.Unavailable);
        });

        it('reaches the ideal level after one second of speech', async () => {
            const state = buildState();
            await state.start();

            feedSpeech(-20, 1100);

            expect(state.voiceLevel$.get()).toBe(VoiceLevel.Ideal);
        });

        it('emits a non-zero motion ratio while speech is present', async () => {
            const state = buildState();
            await state.start();
            const ratios: number[] = [];
            state.voiceMotion.subscribe((ratio) => ratios.push(ratio));

            feedSpeech(-20, 300);

            expect(ratios.some((ratio) => ratio > 0)).toBe(true);
        });

        it('ignores levels received before the recording started', () => {
            const state = buildState();

            feedSpeech(-20, 2000);

            expect(state.voiceLevel$.get()).toBe(VoiceLevel.Unavailable);
        });

        it('switches to paused and ignores levels while paused', async () => {
            const state = buildState();
            await state.start();
            feedSpeech(-20, 1100);

            await state.pause();
            feedSpeech(-20, 1500);

            expect(state.voiceLevel$.get()).toBe(VoiceLevel.Paused);
        });

        it('returns to silence on resume after a measurement', async () => {
            const state = buildState();
            await state.start();
            feedSpeech(-20, 1100);
            await state.pause();

            await state.resume();

            expect(state.voiceLevel$.get()).toBe(VoiceLevel.Silence);
        });

        it('resets to unavailable on stop and emits a zero motion', async () => {
            const state = buildState();
            await state.start();
            const ratios: number[] = [];
            state.voiceMotion.subscribe((ratio) => ratios.push(ratio));
            feedSpeech(-20, 1100);

            await state.stop();

            expect(state.voiceLevel$.get()).toBe(VoiceLevel.Unavailable);
            expect(ratios[ratios.length - 1]).toBe(0);
        });

        it('resets to unavailable on cleanup', async () => {
            const state = buildState();
            await state.start();
            feedSpeech(-20, 1100);

            state.cleanup();

            expect(state.voiceLevel$.get()).toBe(VoiceLevel.Unavailable);
        });
    });
});
