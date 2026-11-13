import { Container } from '@/Core/Container';
import { AppLogger } from '@/Core/AppLogger';
import { WhisperTurboRunner } from './WhisperTurboRunner';

/**
 * WhisperTurboRunnerFactory – Builds the device bench runner over the app's
 * real ExecuTorch backend (react-native-executorch, loaded through a dynamic
 * import so test graphs never pull the native module).
 */
export class WhisperTurboRunnerFactory {
    public async create(): Promise<WhisperTurboRunner> {
        const { ReactNativeExecuTorchBackend } = await import('@/InferenceModel/ExecuTorch/ReactNativeExecuTorchBackend');

        return new WhisperTurboRunner(new ReactNativeExecuTorchBackend(), Container.get(AppLogger));
    }
}

Container.register(WhisperTurboRunnerFactory, () => new WhisperTurboRunnerFactory());
