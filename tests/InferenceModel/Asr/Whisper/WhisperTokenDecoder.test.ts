import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AsrException } from '@/Exception';
import { WhisperTokenDecoder } from '@/InferenceModel/Asr';

const MODEL_DIR = path.join(__dirname, '..', '..', '..', '..', 'fixtures-local', 'models', 'whisper-large-v3-turbo');
const GOLDEN_PATH = path.join(__dirname, 'fixtures', 'whisper_decode_golden.json');

interface GoldenCase {
    readonly mode: string;
    readonly segment: string;
    readonly tokens: readonly number[];
    readonly expected: string;
}

interface GoldenFile {
    readonly source: string;
    readonly nbCases: number;
    readonly cases: readonly GoldenCase[];
}

const readJson = (fileName: string): unknown => JSON.parse(readFileSync(path.join(MODEL_DIR, fileName), 'utf-8'));

const makeTokenizer = (): WhisperTokenDecoder => WhisperTokenDecoder.fromAssets(readJson('vocab.json'), readJson('added_tokens.json'));

// Turbo assets live in the gitignored fixtures-local area: skip where absent (CI)
const isModelAssetsPresent = existsSync(path.join(MODEL_DIR, 'added_tokens.json'));
const describeWithModelAssets: typeof describe = isModelAssetsPresent ? describe : describe.skip;

describeWithModelAssets(WhisperTokenDecoder, () => {
    it('reproduces the HuggingFace tokenizer byte-for-byte on the 40 device reference sequences', () => {
        const golden = JSON.parse(readFileSync(GOLDEN_PATH, 'utf-8')) as GoldenFile;
        const tokenizer = makeTokenizer();

        expect(golden.nbCases).toBe(40);
        for (const goldenCase of golden.cases) {
            expect(tokenizer.decode(goldenCase.tokens)).toBe(goldenCase.expected);
        }
    });

    it('decodes accented French text intact', () => {
        const golden = JSON.parse(readFileSync(GOLDEN_PATH, 'utf-8')) as GoldenFile;
        const tokenizer = makeTokenizer();
        const decoded = tokenizer.decode(golden.cases[0].tokens);

        expect(decoded.trim().startsWith('Et Bertrand')).toBe(true);
        expect(decoded).toContain("l'honneur d'être");
        expect(decoded).toContain('santé mentale');
    });

    it('skips added tokens (prompt, timestamps) instead of decoding their text', () => {
        const tokenizer = makeTokenizer();

        expect(tokenizer.decode([50258, 50265, 50360, 50364])).toBe('');
        expect(tokenizer.decode([50365, 220, 50366])).toBe(' ');
    });

    it('rejects an id outside the vocabulary', () => {
        const tokenizer = makeTokenizer();

        expect(() => tokenizer.decode([999_999])).toThrow(AsrException);
    });
});
