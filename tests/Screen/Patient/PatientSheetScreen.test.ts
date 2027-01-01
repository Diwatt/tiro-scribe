import { Localization } from '@/Localization';
import { PastEncounterView } from '@/ViewModel/Patient/Sheet/Value/PastEncounterView';
import { PatientSheetScreen } from '@/Screen/Patient/PatientSheetScreen';

const LL = new Localization().getLL();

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

const hasProp = (node: unknown, prop: string, expected: string): boolean => {
    if (node === null || typeof node !== 'object') {
        return false;
    }
    if (Array.isArray(node)) {
        return node.some((child) => hasProp(child, prop, expected));
    }
    const element = node as { props?: Record<string, unknown> };
    if (element.props?.[prop] === expected) {
        return true;
    }

    return hasProp(element.props?.children, prop, expected);
};

const PREVIOUS_ROW = new PastEncounterView('enc-old', '1 January 2026', '30 min', 'Opening words');

const renderSheet = (options: {
    previous?: readonly PastEncounterView[];
    lastSummary?: string;
    onOpenVoiceHistory?: () => void;
    onOpenPatientSearch?: () => void;
    onName?: () => void;
} = {}) =>
    PatientSheetScreen({
        name: 'Subject Lotus',
        patientInitial: 'L',
        patientKey: 'patient-lotus',
        recognisedLabel: 'Recognised by voice · 1 encounter',
        facts: [],
        lastAgo: 'Yesterday',
        lastTitle: 'Tuesday · 28 min',
        lastSummary: options.lastSummary,
        previous: options.previous ?? [],
        onBack: jest.fn(),
        onOpenVoiceHistory: options.onOpenVoiceHistory,
        onOpenPatientSearch: options.onOpenPatientSearch,
        onName: options.onName,
    });

describe('PatientSheetScreen', () => {
    it('hides the previous encounters section when there are none', () => {
        const element = renderSheet({ previous: [] });

        expect(hasProp(element, 'label', LL.patientSheet.previous())).toBe(false);
    });

    it('lists the previous encounters when they exist', () => {
        const element = renderSheet({ previous: [PREVIOUS_ROW] });
        const texts = collectText(element);

        expect(hasProp(element, 'label', LL.patientSheet.previous())).toBe(true);
        expect(texts).toContain('1 January 2026');
        expect(texts).toContain('Opening words');
    });

    it('shows the last summary when one is available', () => {
        const element = renderSheet({ lastSummary: 'Le patient dort mieux.' });

        expect(hasProp(element, 'body', 'Le patient dort mieux.')).toBe(true);
    });

    it('hides the summary block without a summary', () => {
        const element = renderSheet();

        expect(hasProp(element, 'body', 'Le patient dort mieux.')).toBe(false);
    });

    it('opens the voice history from its sheet row', () => {
        const onOpenVoiceHistory = jest.fn();
        const element = renderSheet({ onOpenVoiceHistory });

        expect(collectText(element)).toContain(LL.voiceHistory.open());
    });

    it('hides the voice history row without the callback', () => {
        const element = renderSheet();

        expect(collectText(element)).not.toContain(LL.voiceHistory.open());
    });

    it('opens the subject search from its sheet row', () => {
        const element = renderSheet({ onOpenPatientSearch: jest.fn() });
        const texts = collectText(element);

        expect(texts).toContain(LL.patientSearch.open());
        expect(texts).toContain(LL.patientSearch.openHint());
    });

    it('hides the subject search row without the callback', () => {
        const element = renderSheet();

        expect(collectText(element)).not.toContain(LL.patientSearch.open());
    });

    it('offers the name-subject row when the callback is bound', () => {
        const element = renderSheet({ onName: jest.fn() });
        const texts = collectText(element);

        expect(texts).toContain(LL.patientSheet.namePatient());
        expect(texts).toContain(LL.patientSheet.namePatientHint());
    });

    it('hides the name-subject row without the callback', () => {
        const element = renderSheet();

        expect(collectText(element)).not.toContain(LL.patientSheet.namePatient());
    });
});
