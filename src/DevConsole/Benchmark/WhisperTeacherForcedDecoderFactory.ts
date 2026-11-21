import { File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { AsrException } from '@/Exception';
import { NextTokenRules, WhisperModelSettings } from '@/InferenceModel/Asr';
import { WhisperTeacherForcedDecoder } from './WhisperTeacherForcedDecoder';

/**
 * Builds the decoder over the real react-native-executorch backend. Special-token ids come from the
 * generation_config.json and added_tokens.json pushed next to the programs; the suppressed tokens come from the
 * fixture, because the reference decode ran with exactly that list.
 */
export class WhisperTeacherForcedDecoderFactory {
    public async create(suppressTokens: readonly number[]): Promise<WhisperTeacherForcedDecoder> {
        // SAFETY: dynamic import keeps the native module out of the jest module graph.
        const { ReactNativeExecuTorchBackend } = await import(
            '@/InferenceModel/ExecuTorch/ReactNativeExecuTorchBackend'
        );

        return new WhisperTeacherForcedDecoder(
            new ReactNativeExecuTorchBackend(),
            Container.get(AppLogger),
            new NextTokenRules(await this.readModelSettings(suppressTokens)),
        );
    }

    private async readModelSettings(suppressTokens: readonly number[]): Promise<WhisperModelSettings> {
        const documentsPath = Paths.document.uri.replace('file://', '');
        try {
            const generationConfig = JSON.parse(await new File(`file://${documentsPath}/generation_config.json`).text());
            const addedTokens = JSON.parse(await new File(`file://${documentsPath}/added_tokens.json`).text());

            return WhisperModelSettings.fromAssets(generationConfig, addedTokens).withSuppressTokens(suppressTokens);
        } catch (error: unknown) {
            throw new AsrException(
                `The teacher-forcing benchmark needs generation_config.json and added_tokens.json pushed to Documents ` +
                    `next to the programs (${documentsPath}): ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
}

Container.register(WhisperTeacherForcedDecoderFactory, () => new WhisperTeacherForcedDecoderFactory());
