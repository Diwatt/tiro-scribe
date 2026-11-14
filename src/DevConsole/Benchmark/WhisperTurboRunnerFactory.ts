import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { WhisperLogitProcessors, WhisperSpecialTokens } from '@/InferenceModel/Asr';
import { WhisperTurboRunner } from './WhisperTurboRunner';

/**
 * WhisperTurboRunnerFactory – Builds the device bench runner over the app's
 * real ExecuTorch backend (react-native-executorch, loaded through a dynamic
 * import so test graphs never pull the native module). The special-token ids
 * are the turbo model's own, written here once: the tokenizer files do not
 * ship to the device yet — WhisperEngine (T1 step 4) will read them from the
 * model bundle instead. The suppression list stays the fixture's: it is the
 * exact list the reference decode ran with.
 */
export class WhisperTurboRunnerFactory {
    public async create(suppressTokens: readonly number[]): Promise<WhisperTurboRunner> {
        const { ReactNativeExecuTorchBackend } = await import(
            '@/InferenceModel/ExecuTorch/ReactNativeExecuTorchBackend'
        );

        return new WhisperTurboRunner(
            new ReactNativeExecuTorchBackend(),
            Container.get(AppLogger),
            WhisperTurboRunnerFactory.turboLogitProcessors(suppressTokens),
        );
    }

    private static turboLogitProcessors(suppressTokens: readonly number[]): WhisperLogitProcessors {
        const specialTokens = new WhisperSpecialTokens(
            50257,
            50258,
            50364,
            50365,
            suppressTokens,
            [220, 50257],
            50,
            { fr: 50265 },
            50360,
        );

        return new WhisperLogitProcessors(specialTokens);
    }
}

Container.register(WhisperTurboRunnerFactory, () => new WhisperTurboRunnerFactory());
