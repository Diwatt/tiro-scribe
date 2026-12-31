import { DeviceRequirement } from '@/Service/Value/DeviceRequirement';
import { DeviceIncompatibleScreen } from '@/Screen/DeviceIncompatibleScreen';
import { Localization } from '@/Localization';

const LL = new Localization().getLL();

const REQUIREMENTS = [
    new DeviceRequirement('Memory', '1.5 GB', '1.0 GB', false),
    new DeviceRequirement('System', 'iOS 12.0+', 'iOS 17.0', true),
    new DeviceRequirement('Processor', '64-bit', 'arm64', true),
];

const collectText = (node: unknown): string[] => {
    if (typeof node === 'string') {
        return [node];
    }
    if (Array.isArray(node)) {
        return node.flatMap(collectText);
    }
    if (node !== null && typeof node === 'object' && 'props' in node) {
        return collectText((node as { props: { children?: unknown } }).props.children);
    }

    return [];
};

describe('DeviceIncompatibleScreen', () => {
    it('lists the criteria with the real device values and the missed threshold', () => {
        const texts = collectText(DeviceIncompatibleScreen({ requirements: REQUIREMENTS }));

        expect(texts).toContain(LL.incompatible.title());
        expect(texts).toContain('Memory');
        expect(texts).toContain('1.0 GB · 1.5 GB');
        expect(texts).toContain('System');
        expect(texts).toContain('iOS 17.0 · ok');
        expect(texts).toContain('Processor');
        expect(texts).toContain('arm64 · ok');
    });

    it('hides the learn-more button when it opens no page', () => {
        const element = DeviceIncompatibleScreen({ requirements: REQUIREMENTS });

        expect((element.props as { footer?: unknown }).footer).toBeUndefined();
    });

    it('shows the learn-more button only when a callback is provided', () => {
        const element = DeviceIncompatibleScreen({ requirements: REQUIREMENTS, onLearnMore: jest.fn() });

        expect((element.props as { footer?: unknown }).footer).toBeDefined();
    });
});
