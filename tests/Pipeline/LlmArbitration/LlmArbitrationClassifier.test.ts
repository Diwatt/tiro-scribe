import { MeasuredSpeechEvidence } from '@/Entity/MeasuredSpeechEvidence';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { LlmArbitrationClassifier, LlmArbitrationMotive, DiarizationPolicy } from '@/Pipeline';

const policy = DiarizationPolicy.create();
const classifier = new LlmArbitrationClassifier(policy);

function turnOf(
    id: string,
    options: { confidence?: number; label?: string; purity?: number } = {},
): SpeechTurn {
    const evidence =
        options.purity === undefined ? null : new MeasuredSpeechEvidence(options.purity, 1, 0);

    return new SpeechTurn(
        id,
        0,
        1_000,
        'bonjour',
        options.label ?? 'patient',
        0.9,
        'fr',
        options.confidence ?? 1,
        0,
        evidence,
    );
}

describe(LlmArbitrationClassifier, () => {
    it('flags a turn with no therapist or patient label as unattributed', () => {
        expect(classifier.classify(turnOf('t1', { label: SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL }))).toBe(
            LlmArbitrationMotive.Unattributed,
        );
    });

    it('flags a measured majority under the purity threshold as mixed voices', () => {
        expect(classifier.classify(turnOf('t1', { purity: 0.5 }))).toBe(LlmArbitrationMotive.MixedVoices);
    });

    it('flags a confidence under the net-margin gate as a gray band', () => {
        expect(classifier.classify(turnOf('t1', { confidence: policy.netMarginAbove - 0.1 }))).toBe(
            LlmArbitrationMotive.GrayBand,
        );
    });

    it('leaves a confident mono-voice turn out of the arbitration', () => {
        expect(classifier.classify(turnOf('t1', { purity: 0.95 }))).toBeNull();
    });

    it('treats a stored turn without evidence as unmeasured, never mixed', () => {
        const legacy = { ...turnOf('t1', { purity: 0.5 }), speakerEvidence: undefined } as unknown as SpeechTurn;

        expect(classifier.classify(legacy)).toBeNull();
    });

    it('keeps an unnamed turn unattributed even when its purity is low', () => {
        const turn = turnOf('t1', { label: SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, purity: 0.5 });

        expect(classifier.classify(turn)).toBe(LlmArbitrationMotive.Unattributed);
    });

    it('keeps a mixed voice ahead of a lower confidence', () => {
        const turn = turnOf('t1', { confidence: policy.netMarginAbove - 0.1, purity: 0.5 });

        expect(classifier.classify(turn)).toBe(LlmArbitrationMotive.MixedVoices);
    });
});
