import { MeasuredSpeechEvidence } from '@/Entity/MeasuredSpeechEvidence';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import {
    LlmArbitrationMotive,
    LlmArbitrationRequest,
    LlmArbitrationTurn,
    SpeakerArbitrationPrompt,
} from '@/Pipeline';

const prompt = new SpeakerArbitrationPrompt();

const turnOf = (
    id: string,
    options: {
        confidence?: number;
        label?: string;
        motive?: LlmArbitrationMotive | null;
        purity?: number;
        text?: string;
    } = {},
): LlmArbitrationTurn =>
    new LlmArbitrationTurn(
        new SpeechTurn(
            id,
            0,
            1_000,
            options.text ?? 'bonjour',
            options.label ?? 'patient',
            0.9,
            'fr',
            options.confidence ?? 0.5,
            0,
            options.purity === undefined ? null : new MeasuredSpeechEvidence(options.purity, 0.8, 0.1),
        ),
        options.motive === undefined ? null : options.motive,
    );

describe(SpeakerArbitrationPrompt, () => {
    it('is versioned', () => {
        expect(SpeakerArbitrationPrompt.VERSION).toBe(2);
    });

    it('numbers every turn from one instead of echoing its id', () => {
        const request = new LlmArbitrationRequest(
            [turnOf('turn-9f8a7b6c-1234'), turnOf('turn-0a1b2c3d-5678')],
            null,
            'fr',
        );

        const rendered = prompt.render(request);

        expect(rendered).toContain('- 1 | confident | patient |');
        expect(rendered).toContain('- 2 | confident | patient |');
        expect(rendered).not.toContain('turn-9f8a7b6c-1234');
    });

    it('renders each motive with its own tag and its evidence', () => {
        const request = new LlmArbitrationRequest(
            [
                turnOf('t1', { motive: LlmArbitrationMotive.GrayBand, confidence: 0.42, purity: 0.61 }),
                turnOf('t2', { motive: LlmArbitrationMotive.Unattributed, confidence: 0.3 }),
                turnOf('t3', { motive: LlmArbitrationMotive.MixedVoices, purity: 0.5 }),
                turnOf('t4'),
            ],
            null,
            'fr',
        );

        const rendered = prompt.render(request);

        expect(rendered).toContain('- 1 | gray-band | patient | conf=0.42 purity=0.61 | "bonjour"');
        expect(rendered).toContain('- 2 | unattributed | patient | conf=0.30 purity=- | "bonjour"');
        expect(rendered).toContain('- 3 | mixed-voices | patient | conf=0.50 purity=0.50 | [0]bonjour');
        expect(rendered).toContain('- 4 | confident | patient | conf=0.50 purity=- | "bonjour"');
    });

    it('indexes the words of a mixed-voices turn only', () => {
        const request = new LlmArbitrationRequest(
            [
                turnOf('t1', { motive: LlmArbitrationMotive.MixedVoices, text: 'Bonjour comment allez-vous' }),
                turnOf('t2', { text: 'Bonjour comment allez-vous' }),
            ],
            null,
            'fr',
        );

        const rendered = prompt.render(request);

        expect(rendered).toContain('[0]Bonjour [1]comment [2]allez [3]vous');
        expect(rendered).toContain('| "Bonjour comment allez-vous"');
    });

    it('appends the collation delta when the request carries one', () => {
        const request = new LlmArbitrationRequest([turnOf('t1')], 'turn=t1 ref="bonjour"', 'fr');

        const rendered = prompt.render(request);

        expect(rendered).toContain('Collation delta (reference against the native tracks):');
        expect(rendered).toContain('turn=t1 ref="bonjour"');
    });

    it('states the strict JSON contract with a numeric turn id', () => {
        const rendered = prompt.render(new LlmArbitrationRequest([turnOf('t1')], null, 'fr'));

        expect(rendered).toContain('"decisions":[{"turnId":1,"speaker":"therapist","reason":"dialogue_coherence"}]');
        expect(rendered).toContain('"splits":[{"turnId":2,"splitBeforeWord":3');
        expect(rendered).toContain('Return {"decisions":[],"splits":[]} when nothing must change.');
        expect(rendered).toContain('Never rewrite the text.');
    });
});
