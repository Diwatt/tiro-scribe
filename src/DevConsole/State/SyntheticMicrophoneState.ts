import { observable } from '@legendapp/state';
import { File, Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { SyntheticPlaybackSpeed } from '../Value/SyntheticPlaybackSpeed';
import { ErrorMessage } from '@/Exception';

/**
 * SyntheticMicrophoneState - arms the dev-only synthetic microphone so a
 * recording started from the home screen consumes a device fixture as if it
 * were the mic: the J1 bench of the live pipeline (docs/LIVE_PIPELINE.md).
 * x1 replays in real time, x10 accelerates E2E-style runs. Disarming
 * restores the real microphone; the native gate refuses release builds.
 */
export class SyntheticMicrophoneState {
    public static readonly DEFAULT_WAV_FILE_NAME = 'podcast_16k.wav';

    public readonly wavFileName$ = observable(SyntheticMicrophoneState.DEFAULT_WAV_FILE_NAME);
    public readonly isAccelerated$ = observable(false);
    public readonly isArmed$ = observable(false);
    public readonly isLoading$ = observable(false);
    /** The armed source line (file and speed), null while the real microphone is live. */
    public readonly armedSummary$ = observable<string | null>(null);
    public readonly error$ = observable<string | null>(null);

    public constructor(private readonly logger: AppLogger) {}

    public setWavFileName(input: string): void {
        this.wavFileName$.set(input);
    }

    public setAccelerated(input: boolean): void {
        this.isAccelerated$.set(input);
    }

    /** Arms the synthetic microphone from the card form: resolves the fixture
     * against device Documents, refuses a missing file, installs the replay. */
    public async installWithFormValues(): Promise<void> {
        try {
            const wavFileName = this.wavFileName$.get().trim();
            const posixPath = SyntheticMicrophoneState.getDocumentsPath(wavFileName);
            const playbackSpeed = this.isAccelerated$.get()
                ? SyntheticPlaybackSpeed.Accelerated
                : SyntheticPlaybackSpeed.RealTime;
            this.isLoading$.set(true);
            SyntheticMicrophoneState.assertFixtureExists(posixPath, wavFileName);
            await SecureRecorder.installSyntheticMicrophone(posixPath, playbackSpeed);
            this.isArmed$.set(true);
            this.error$.set(null);
            this.armedSummary$.set(`${wavFileName} · x${playbackSpeed}`);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.error$.set(message);
            this.logger.error('[SyntheticMicrophoneState] install failed', { message });
            throw error;
        } finally {
            this.isLoading$.set(false);
        }
    }

    /** Restores the real microphone: a silent no-op on the native side when
     * no synthetic microphone is installed. */
    public async uninstall(): Promise<void> {
        try {
            this.isLoading$.set(true);
            await SecureRecorder.uninstallSyntheticMicrophone();
            this.isArmed$.set(false);
            this.armedSummary$.set(null);
            this.error$.set(null);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.error$.set(message);
            this.logger.error('[SyntheticMicrophoneState] uninstall failed', { message });
            throw error;
        } finally {
            this.isLoading$.set(false);
        }
    }

    /** @throws {BenchmarkException} When the fixture is not on the device. */
    private static assertFixtureExists(posixPath: string, wavFileName: string): void {
        const fixture = new File(`file://${posixPath}`);
        if (!fixture.exists) {
            throw new BenchmarkException(
                `The fixture ${wavFileName} is not on the device Documents - push it first`,
                'FIXTURE_NOT_FOUND',
            );
        }
    }

    private static getDocumentsPath(relativePath: string): string {
        return `${Paths.document.uri.replace('file://', '')}${relativePath}`;
    }
}

Container.register(SyntheticMicrophoneState, () => new SyntheticMicrophoneState(Container.get(AppLogger)));
