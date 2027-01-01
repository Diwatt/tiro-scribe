import { TranscriptTurn } from '@/Components/DataDisplay/TranscriptTurn';
import { Speaker } from '@/Entity';
import { expandTree, findElements } from '../../helpers/renderTree';

const renderTurn = (speaker: Speaker): unknown =>
    expandTree(
        TranscriptTurn({
            speaker,
            speakerLabel: speaker === Speaker.Therapist ? 'You' : 'Patient',
            speakerInitial: speaker === Speaker.Therapist ? 'Y' : 'P',
            text: 'The words spoken',
            time: '00:01',
        }),
    );

const flattenStyle = (style: unknown): Record<string, unknown> => {
    if (Array.isArray(style)) {
        return style.reduce<Record<string, unknown>>((merged, entry) => ({ ...merged, ...flattenStyle(entry) }), {});
    }
    if (typeof style === 'object' && style !== null) {
        return style as Record<string, unknown>;
    }

    return {};
};

const stylesMatching = (element: unknown, predicate: (style: Record<string, unknown>) => boolean): Record<string, unknown>[] =>
    findElements(element, (props) => props.style !== undefined)
        .map((found) => flattenStyle(found.props.style))
        .filter((style) => predicate(style));

describe('TranscriptTurn', () => {
    it('aligns the therapist turn to the right', () => {
        const element = renderTurn(Speaker.Therapist);

        const turn = stylesMatching(element, (style) => style.gap === 6)[0];
        const header = stylesMatching(element, (style) => style.flexDirection === 'row')[0];
        const text = stylesMatching(element, (style) => style.fontSize === 16 && style.lineHeight === 26)[0];

        expect(turn.paddingLeft).toBe(32);
        expect(turn.paddingRight).toBeUndefined();
        expect(header.justifyContent).toBe('flex-end');
        expect(text.textAlign).toBe('right');
    });

    it('aligns the patient turn to the left', () => {
        const element = renderTurn(Speaker.Patient);

        const turn = stylesMatching(element, (style) => style.gap === 6)[0];
        const header = stylesMatching(element, (style) => style.flexDirection === 'row')[0];
        const text = stylesMatching(element, (style) => style.fontSize === 16 && style.lineHeight === 26)[0];

        expect(turn.paddingRight).toBe(32);
        expect(turn.paddingLeft).toBeUndefined();
        expect(header.justifyContent).toBeUndefined();
        expect(text.textAlign).toBe('left');
    });

    it('hides the header on the following turns of the same group', () => {
        const element = expandTree(
            TranscriptTurn({
                speaker: Speaker.Therapist,
                speakerLabel: 'You',
                speakerInitial: 'Y',
                text: 'The words spoken',
                isFirstOfGroup: false,
            }),
        );

        expect(stylesMatching(element, (style) => style.flexDirection === 'row' && style.gap === 8)).toHaveLength(0);
    });
});
