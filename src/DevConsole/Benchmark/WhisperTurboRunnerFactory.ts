import { File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { AsrException } from '@/Exception';
import { NextTokenRules, WhisperModelSettings } from '@/InferenceModel/Asr';
import { WhisperTurboRunner } from './WhisperTurboRunner';

/**
 * WhisperTurboRunnerFactory – Builds the device bench runner over the app's
 * real ExecuTorch backend (react-native-executorch, loaded through a dynamic
 * import so test graphs never pull the native module). Every special-token id
 * comes from the turbo bundle's own files (generation_config.json and
 * added_tokens.json, pushed next to the programs); the suppression list stays
 * the fixture's: it is the exact list the reference decode ran with.
 */
export class WhisperTurboRunnerFactory {
    public async create(suppressTokens: readonly number[]): Promise<WhisperTurboRunner> {
        const { ReactNativeExecuTorchBackend } = await import(
            '@/InferenceModel/ExecuTorch/ReactNativeExecuTorchBackend'
        );

        return new WhisperTurboRunner(
            new ReactNativeExecuTorchBackend(),
            Container.get(AppLogger),
            new NextTokenRules(await this.readModelSettings(suppressTokens)),
        );
    }

    private async readModelSettings(suppressTokens: readonly number[]): Promise<WhisperModelSettings> {
        const documents = Paths.document.uri.replace('file://', '');
        try {
            const generationConfig = JSON.parse(await new File(`file://${documents}/generation_config.json`).text());
            const addedTokens = JSON.parse(await new File(`file://${documents}/added_tokens.json`).text());

            return WhisperModelSettings.fromAssets(generationConfig, addedTokens).withSuppressTokens(suppressTokens);
        } catch (error: unknown) {
            throw new AsrException(
                `The turbo bench needs generation_config.json and added_tokens.json pushed to Documents next to the ` +
                    `programs (${documents}): ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
}

Container.register(WhisperTurboRunnerFactory, () => new WhisperTurboRunnerFactory());
