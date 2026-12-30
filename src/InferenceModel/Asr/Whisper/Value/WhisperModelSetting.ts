import { TokenRule } from 'tiro-dsp';
import { z } from 'zod';
import { AsrException } from '@/Exception';
import { ErrorMessage } from '@/Exception';

/**
 * WhisperModelSetting - the special-token ids and decode rules an exported
 * Whisper model must honor, read from its own files (generation_config.json
 * and added_tokens.json) instead of written from memory: small and large-v3
 * models share the ids today, but a future export may not. Also carries the
 * transcribe prompt ([sot, language, transcribe task]) WhisperTranscriber
 * primes every segment with.
 */
export class WhisperModelSetting {
    private static readonly GENERATION_CONFIG_SCHEMA = z.object({
        eos_token_id: z.number(),
        decoder_start_token_id: z.number(),
        no_timestamps_token_id: z.number(),
        suppress_tokens: z.array(z.number()),
        begin_suppress_tokens: z.array(z.number()),
        max_initial_timestamp_index: z.number(),
        lang_to_id: z.record(z.string(), z.number()),
        task_to_id: z.record(z.string(), z.number()),
    });
    private static readonly ADDED_TOKENS_SCHEMA = z.record(z.string(), z.number());
    /** Timestamp added tokens look like `<|6.02|>`: seconds within the segment. */
    private static readonly TIMESTAMP_TOKEN_PATTERN = /^<\|\d+\.\d{2}\|>$/;

    public constructor(
        public readonly eosId: number,
        public readonly sotId: number,
        public readonly noTimestampsId: number,
        public readonly timestampBeginId: number,
        public readonly suppressTokens: readonly number[],
        public readonly beginSuppressTokens: readonly number[],
        public readonly maxInitialTimestampIndex: number,
        public readonly languageIdByTag: Readonly<Record<string, number>>,
        public readonly transcribeTaskId: number,
    ) {}

    public static fromAssets(generationConfig: unknown, addedTokens: unknown): WhisperModelSetting {
        const config = WhisperModelSetting.parseOrThrow(
            WhisperModelSetting.GENERATION_CONFIG_SCHEMA,
            generationConfig,
            'generation_config.json',
        );
        const added = WhisperModelSetting.parseOrThrow(
            WhisperModelSetting.ADDED_TOKENS_SCHEMA,
            addedTokens,
            'added_tokens.json',
        );
        const timestampBeginId = WhisperModelSetting.timestampBeginId(added);

        return new WhisperModelSetting(
            config.eos_token_id,
            config.decoder_start_token_id,
            config.no_timestamps_token_id,
            timestampBeginId,
            config.suppress_tokens,
            config.begin_suppress_tokens,
            config.max_initial_timestamp_index,
            WhisperModelSetting.normalizeLanguageTags(config.lang_to_id),
            config.task_to_id.transcribe,
        );
    }

    public getLanguageTokenId(languageTag: string): number {
        const languageId = this.languageIdByTag[languageTag];
        if (languageId === undefined) {
            throw new AsrException(`Whisper model has no language id for '${languageTag}'`);
        }

        return languageId;
    }

    /** The decode prompt opening every segment in timestamps mode: sot, language, transcribe task. */
    public buildTranscribePrompt(languageTag: string): readonly number[] {
        return [this.sotId, this.getLanguageTokenId(languageTag), this.transcribeTaskId];
    }

    /** The token-rule contract the native picker consumes, built from these ids and suppression lists. */
    public buildTokenRule(): TokenRule {
        return new TokenRule(
            this.eosId,
            this.noTimestampsId,
            this.timestampBeginId,
            this.maxInitialTimestampIndex,
            this.suppressTokens,
            this.beginSuppressTokens,
        );
    }

    /** The decode scan treats the suppressed and marker tokens as text-side
     * ids and the timestamp region as suppression-free: a model breaking that
     * layout would silently decode wrong, so it is rejected here. */
    public validateLayout(): void {
        const textSideIds = [this.eosId, this.noTimestampsId, ...this.suppressTokens, ...this.beginSuppressTokens];
        const offender = textSideIds.find((tokenId) => tokenId >= this.timestampBeginId);
        if (offender !== undefined) {
            throw new AsrException(
                `Whisper settings put token ${offender} in the timestamp region (first timestamp id ${this.timestampBeginId})`,
            );
        }
    }

    /** A copy of these settings holding the handed suppression list instead of
     * the model's own — the decode reference ran with an exact list a caller
     * may have to replay. */
    public withSuppressTokens(suppressTokens: readonly number[]): WhisperModelSetting {
        return new WhisperModelSetting(
            this.eosId,
            this.sotId,
            this.noTimestampsId,
            this.timestampBeginId,
            suppressTokens,
            this.beginSuppressTokens,
            this.maxInitialTimestampIndex,
            this.languageIdByTag,
            this.transcribeTaskId,
        );
    }

    /** The smallest added-token id matching the timestamp format: the id of `<|0.00|>`. */
    private static timestampBeginId(addedTokens: Readonly<Record<string, number>>): number {
        const timestampIds = Object.entries(addedTokens)
            .filter(([content]) => WhisperModelSetting.TIMESTAMP_TOKEN_PATTERN.test(content))
            .map(([, id]) => id);
        if (timestampIds.length === 0) {
            throw new AsrException('Whisper added_tokens carries no timestamp token');
        }

        return Math.min(...timestampIds);
    }

    /** generation_config lists language ids under their raw HF content ('<|fr|>');
     * the app hands plain BCP-47-ish tags ('fr'). */
    private static normalizeLanguageTags(
        languageIdByContent: Readonly<Record<string, number>>,
    ): Record<string, number> {
        const languageIdByTag: Record<string, number> = {};
        for (const [content, id] of Object.entries(languageIdByContent)) {
            languageIdByTag[content.replaceAll('<|', '').replaceAll('|>', '')] = id;
        }

        return languageIdByTag;
    }

    private static parseOrThrow<T>(schema: z.ZodType<T>, assets: unknown, fileName: string): T {
        try {
            return schema.parse(assets);
        } catch (error: unknown) {
            throw new AsrException(
                `Whisper ${fileName} does not match the expected shape: ${ErrorMessage.describe(error)}`,
            );
        }
    }
}
