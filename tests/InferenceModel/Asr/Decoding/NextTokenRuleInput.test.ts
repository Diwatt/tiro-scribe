import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { NextTokenRuleInput, TimestampGrammar, TimestampsMode, WhisperModelSetting } from '@/InferenceModel/Asr';

const FIXTURE_PATH = path.join(__dirname, '..', '..', '..', '..', 'tools', 'fixtures', 'grammar_states_v3.json');
const MODEL_DIR = path.join(__dirname, '..', '..', '..', '..', 'fixtures-local', 'models', 'whisper-large-v3-turbo');

type ExportedState = [number, number, number, number, number];
type ExportedSegment = { segment: number; tokenIds: number[]; states: ExportedState[] };

// Turbo assets live in the gitignored fixtures-local area: skip where absent (CI)
const isModelAssetsPresent = existsSync(path.join(MODEL_DIR, 'added_tokens.json'));
const describeWithModelAssets: typeof describe = isModelAssetsPresent ? describe : describe.skip;

const readState = (grammar: NextTokenRuleInput): number[] => Array.from(grammar.toTensorInput()).map(Number);

describeWithModelAssets(NextTokenRuleInput, () => {
    let fixture!: { tsBegin: number; segments: ExportedSegment[] };
    let rules!: TimestampGrammar;

    beforeAll(() => {
        fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf-8')) as { tsBegin: number; segments: ExportedSegment[] };
        const settings = WhisperModelSetting.fromAssets(
            JSON.parse(readFileSync(path.join(MODEL_DIR, 'generation_config.json'), 'utf-8')),
            JSON.parse(readFileSync(path.join(MODEL_DIR, 'added_tokens.json'), 'utf-8')),
        );
        rules = new TimestampGrammar(settings);
    });
    it('matches the export on the two opening steps: first choice forces the initial timestamps, text follows', () => {
        const segment = fixture.segments[0];
        const first = rules.computeGrammarState([], true, TimestampsMode.WithTimestamps);
        expect(readState(first)).toEqual(segment.states[0]);
        const second = rules.computeGrammarState([segment.tokenIds[0]], false, TimestampsMode.WithTimestamps);
        expect(readState(second)).toEqual(segment.states[1]);
    });

    it('computes every exported state of every v3 segment exactly (27 segments, token per token)', () => {
        const mismatches: string[] = [];
        for (const segment of fixture.segments) {
            const generated: number[] = [];
            segment.states.forEach((expected, index) => {
                const grammar = rules.computeGrammarState(generated, index === 0, TimestampsMode.WithTimestamps);
                const computed = readState(grammar);
                if (computed.some((value, position) => value !== expected[position])) {
                    const label = `s${String(segment.segment).padStart(2, '0')}@${index}`;
                    mismatches.push(`${label}: expected [${expected.join(', ')}] got [${computed.join(', ')}]`);
                }
                generated.push(segment.tokenIds[index]);
            });
        }
        expect(mismatches).toEqual([]);
    });

    it('flags the notimestamps mode in the state', () => {
        const grammar = rules.computeGrammarState([100, 200], false, TimestampsMode.WithoutTimestamps);
        expect(grammar.timestampsMode).toBe(false);
    });
});
