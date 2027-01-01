import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AsrException } from '@/Exception';
import { TokenRuleSetting, WhisperModelSetting } from '@/InferenceModel/Asr';

const MODEL_DIR = path.join(__dirname, '..', '..', '..', '..', 'fixtures-local', 'models', 'whisper-large-v3-turbo');

// Turbo assets live in the gitignored fixtures-local area: skip where absent (CI)
const isModelAssetsPresent = existsSync(path.join(MODEL_DIR, 'added_tokens.json'));
const describeWithModelAssets: typeof describe = isModelAssetsPresent ? describe : describe.skip;

const readJson = (fileName: string): unknown => JSON.parse(readFileSync(path.join(MODEL_DIR, fileName), 'utf-8'));

describeWithModelAssets(WhisperModelSetting, () => {
    it('reads the turbo model ids from its own generation config and added tokens', () => {
        const tokens = WhisperModelSetting.fromAssets(readJson('generation_config.json'), readJson('added_tokens.json'));

        expect(tokens.tokenRule.eosId).toBe(50257);
        expect(tokens.sotId).toBe(50258);
        expect(tokens.tokenRule.noTimestampsId).toBe(50364);
        expect(tokens.tokenRule.timestampBeginId).toBe(50365);
        expect(tokens.tokenRule.suppressTokens.length).toBeGreaterThanOrEqual(80);
        expect(tokens.tokenRule.suppressTokens).toContain(50258);
        expect(tokens.tokenRule.beginSuppressTokens).toEqual([220, 50257]);
        expect(tokens.tokenRule.maxInitialTimestampIndex).toBe(50);
        expect(tokens.getLanguageTokenId('fr')).toBe(50265);
        expect(tokens.transcribeTaskId).toBe(50360);
    });

    it('builds the timestamps-mode transcribe prompt from the config ids', () => {
        const tokens = WhisperModelSetting.fromAssets(readJson('generation_config.json'), readJson('added_tokens.json'));

        expect(tokens.buildTranscribePrompt('fr')).toEqual([50258, 50265, 50360]);
    });

    it('rejects an unknown language tag', () => {
        const tokens = WhisperModelSetting.fromAssets(readJson('generation_config.json'), readJson('added_tokens.json'));

        expect(() => tokens.getLanguageTokenId('klingon')).toThrow(AsrException);
    });

    it('rejects a generation config missing the suppression rules', () => {
        const config = readJson('generation_config.json') as Record<string, unknown>;
        const incomplete = { ...config };
        delete incomplete.suppress_tokens;

        expect(() => WhisperModelSetting.fromAssets(incomplete, readJson('added_tokens.json'))).toThrow(AsrException);
    });

    it('rejects added tokens without any timestamp token', () => {
        const addedTokens = { '<|endoftext|>': 50257 };

        expect(() => WhisperModelSetting.fromAssets(readJson('generation_config.json'), addedTokens)).toThrow(AsrException);
    });
});

describe(WhisperModelSetting, () => {
    it('builds the native token rule from the model ids and suppression lists', () => {
        const settings = new WhisperModelSetting(
            new TokenRuleSetting(50257, 50364, 50365, 50, [1, 2], [220]),
            50258,
            { fr: 50265 },
            50360,
        );

        const rule = settings.buildTokenRule();

        expect(rule.eosId).toBe(50257);
        expect(rule.noTimestampsId).toBe(50364);
        expect(rule.timestampBeginId).toBe(50365);
        expect(rule.maxInitialTimestampIndex).toBe(50);
        expect(rule.suppressTokens).toEqual([1, 2]);
        expect(rule.beginSuppressTokens).toEqual([220]);
    });
});
