import { Pressable } from 'react-native';
import { VoiceMomentPanel } from '@/Screen/Encounter/Voice/VoiceMomentPanel';
import { MomentTimelineView } from '@/ViewModel/Encounter/Sheet/Voice/Value/MomentTimelineView';

type Element = { type?: unknown; props: Record<string, unknown> & { children?: unknown } };

const findAll = (node: unknown, type: unknown): Element[] => {
    if (Array.isArray(node)) {
        return node.flatMap((child) => findAll(child, type));
    }
    if (node === null || typeof node !== 'object') {
        return [];
    }
    const element = node as Element;

    return element.type === type ? [element] : findAll(element.props?.children, type);
};

const momentsOf = (): MomentTimelineView =>
    new MomentTimelineView([0.2, 0.6], '2 longues pauses dans la séance.', 12_000);

describe('VoiceMomentPanel', () => {
    it('opens the transcript at the first counted pause', () => {
        const onOpenTranscript = jest.fn();
        const element = VoiceMomentPanel({ moments: momentsOf(), onOpenTranscript });
        const [button] = findAll(element, Pressable);

        (button.props.onPress as () => void)();

        expect(onOpenTranscript).toHaveBeenCalledWith(12_000);
    });

    it('leaves the action out without a callback', () => {
        const element = VoiceMomentPanel({ moments: momentsOf() });

        expect(findAll(element, Pressable)).toHaveLength(0);
    });
});
