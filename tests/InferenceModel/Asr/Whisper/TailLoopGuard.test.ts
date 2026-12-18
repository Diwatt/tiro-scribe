import { TailLoopGuard } from '@/InferenceModel/Asr';
import { SpeechSegment } from '@/InferenceModel/Asr';

describe(TailLoopGuard, () => {
    it('leaves healthy segments untouched', () => {
        const guard = new TailLoopGuard();
        const segments = [new SpeechSegment(0, 2000, 'bonjour tout le monde', 0.9)];

        expect(guard.flagSuspectedTailLoop(segments)).toBeNull();
        expect(segments[0].confidence).toBe(0.9);
    });

    it('flags a fast repeated-word tail and downgrades its confidence', () => {
        const guard = new TailLoopGuard();
        const looping = new SpeechSegment(1000, 1500, 'encore encore encore encore', 0.9);
        const segments = [new SpeechSegment(0, 1000, 'bonjour', 0.9), looping];

        expect(guard.flagSuspectedTailLoop(segments)).toBe(1000);
        expect(segments[1].confidence).toBe(TailLoopGuard.LOOP_BREAK_CONFIDENCE);
        expect(segments[0].confidence).toBe(0.9);
    });

    it('does not flag a repeated word spread over a long piece', () => {
        const guard = new TailLoopGuard();
        const segments = [new SpeechSegment(0, 30_000, 'encore encore encore encore', 0.9)];

        expect(guard.flagSuspectedTailLoop(segments)).toBeNull();
    });
});
