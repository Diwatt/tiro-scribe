import { SyntheticMicrophoneState } from '@/DevConsole/State/SyntheticMicrophoneState';
import { SecureRecorder } from 'secure-recorder';

jest.mock('expo-file-system', () => {
    const presentFiles = new Set<string>();
    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            return presentFiles.has(this.uri);
        }
    }

    return { File: MockFile, Paths: { document: { uri: 'file:///data/files/' } }, presentFiles };
});

const presentFiles = jest.requireMock('expo-file-system').presentFiles as Set<string>;
const DOCUMENTS_ROOT = '/data/files/';
const FIXTURE_URI = `file://${DOCUMENTS_ROOT}podcast_16k.wav`;

const makeLogger = (): { debug: jest.Mock; info: jest.Mock; error: jest.Mock } => ({
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
});

const makeState = (): SyntheticMicrophoneState => new SyntheticMicrophoneState(makeLogger() as never);

describe(SyntheticMicrophoneState, () => {
    let installSpy: jest.SpyInstance;
    let uninstallSpy: jest.SpyInstance;

    beforeEach(() => {
        presentFiles.clear();
        installSpy = jest.spyOn(SecureRecorder, 'installSyntheticMicrophone').mockResolvedValue(undefined);
        uninstallSpy = jest.spyOn(SecureRecorder, 'uninstallSyntheticMicrophone').mockResolvedValue(undefined);
    });

    it('defaults to the podcast fixture at real-time speed', () => {
        const state = makeState();

        expect(state.wavFileName$.get()).toBe('podcast_16k.wav');
        expect(state.isAccelerated$.get()).toBe(false);
        expect(state.isArmed$.get()).toBe(false);
    });

    it('arms the fixture resolved against device Documents without the file:// prefix', async () => {
        presentFiles.add(FIXTURE_URI);
        const state = makeState();

        await state.installWithFormValues();

        expect(installSpy).toHaveBeenCalledWith('/data/files/podcast_16k.wav', 1);
        expect(state.isArmed$.get()).toBe(true);
        expect(state.armedSummary$.get()).toBe('podcast_16k.wav · x1');
        expect(state.error$.get()).toBeNull();
        expect(state.isLoading$.get()).toBe(false);
    });

    it('arms at ten times the real-time speed when acceleration is on', async () => {
        presentFiles.add(FIXTURE_URI);
        const state = makeState();
        state.setAccelerated(true);

        await state.installWithFormValues();

        expect(installSpy).toHaveBeenCalledWith('/data/files/podcast_16k.wav', 10);
        expect(state.armedSummary$.get()).toBe('podcast_16k.wav · x10');
    });

    it('refuses a fixture missing from the device and installs nothing', async () => {
        const state = makeState();

        await expect(state.installWithFormValues()).rejects.toMatchObject({ code: 'FIXTURE_NOT_FOUND' });

        expect(installSpy).not.toHaveBeenCalled();
        expect(state.isArmed$.get()).toBe(false);
        expect(state.error$.get()).toContain('podcast_16k.wav');
    });

    it('disarms and reports the real microphone again', async () => {
        presentFiles.add(FIXTURE_URI);
        const state = makeState();
        await state.installWithFormValues();

        await state.uninstall();

        expect(uninstallSpy).toHaveBeenCalledTimes(1);
        expect(state.isArmed$.get()).toBe(false);
        expect(state.armedSummary$.get()).toBeNull();
        expect(state.error$.get()).toBeNull();
        expect(state.isLoading$.get()).toBe(false);
    });
});
