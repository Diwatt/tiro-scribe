import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AsrException } from '@/Exception';
import { WhisperSpecialTokens } from '@/InferenceModel/Asr';

const MODEL_DIR = path.join(__dirname, '..', '..', '..', 'fixtures-local', 'models', 'whisper-large-v3-turbo');

const readJson = (fileName: string): unknown => JSON.parse(readFileSync(path.join(MODEL_DIR, fileName), 'utf-8'));

describe(WhisperSpecialTokens, () => {
    it('reads the turbo model ids from its own generation config and added tokens', () => {
        const tokens = WhisperSpecialTokens.fromAssets(readJson('generation_config.json'), readJson('added_tokens.json'));

        expect(tokens.eosId).toBe(50257);
        expect(tokens.sotId).toBe(50258);
        expect(tokens.noTimestampsId).toBe(50364);
        expect(tokens.timestampBeginId).toBe(50365);
        expect(tokens.suppressTokens.length).toBeGreaterThanOrEqual(80);
        expect(tokens.suppressTokens).toContain(50258);
        expect(tokens.beginSuppressTokens).toEqual([220, 50257]);
        expect(tokens.maxInitialTimestampIndex).toBe(50);
        expect(tokens.languageId('fr')).toBe(50265);
        expect(tokens.transcribeTaskId).toBe(50360);
    });

    it('builds the timestamps-mode transcribe prompt from the config ids', () => {
        const tokens = WhisperSpecialTokens.fromAssets(readJson('generation_config.json'), readJson('added_tokens.json'));

        expect(tokens.transcribePrompt('fr')).toEqual([50258, 50265, 50360]);
    });

    it('rejects an unknown language tag', () => {
        const tokens = WhisperSpecialTokens.fromAssets(readJson('generation_config.json'), readJson('added_tokens.json'));

        expect(() => tokens.languageId('klingon')).toThrow(AsrException);
    });

    it('rejects a generation config missing the suppression rules', () => {
        const config = readJson('generation_config.json') as Record<string, unknown>;
        const incomplete = { ...config };
        delete incomplete.suppress_tokens;

        expect(() => WhisperSpecialTokens.fromAssets(incomplete, readJson('added_tokens.json'))).toThrow(AsrException);
    });

    it('rejects added tokens without any timestamp token', () => {
        const addedTokens = { '<|endoftext|>': 50257 };

        expect(() => WhisperSpecialTokens.fromAssets(readJson('generation_config.json'), addedTokens)).toThrow(AsrException);
    });
});
