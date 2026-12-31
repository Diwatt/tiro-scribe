import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import { PatientAskScreen } from '@/Screen/PatientSearch/PatientAskScreen';
import { PreparationView } from '@/ViewModel/PatientSearch/Value/PreparationView';
import { AskFormatter } from '@/ViewModel/PatientSearch/AskFormatter';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const display = new AskFormatter(localization, new DateFormatter(localization));
const VIEW = display.getAskView([
    new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', createdAt: dayjs.utc('2026-05-27T10:00:00Z') }),
    new Encounter({ therapistId: 'therapist-1', uuid: 'enc-2', createdAt: dayjs.utc('2026-11-04T10:00:00Z') }),
]);

const EXPANDABLE = new Set(['PatientPreparationNotice', 'PillButton']);

const expand = (node: unknown): unknown => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return node;
    }
    if (Array.isArray(node)) {
        return node.map(expand);
    }
    const element = node as { type?: { name?: string } | string; props?: Record<string, unknown> };
    if (typeof element.type === 'function' && element.props !== undefined) {
        const name = (element.type as { name?: string }).name ?? '';
        if (EXPANDABLE.has(name)) {
            return expand((element.type as (props: Record<string, unknown>) => unknown)(element.props));
        }
    }
    if (element.props?.children !== undefined) {
        return { ...element, props: { ...element.props, children: expand(element.props.children) } };
    }

    return node;
};

const collectText = (node: unknown): string[] => {
    if (typeof node === 'string' || typeof node === 'number') {
        return [String(node)];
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
    if (node === null || node === undefined || typeof node !== 'object') {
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

const hasPropWhere = (node: unknown, prop: string, predicate: (value: unknown) => boolean): boolean => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return false;
    }
    if (Array.isArray(node)) {
        return node.some((child) => hasPropWhere(child, prop, predicate));
    }
    const element = node as { props?: Record<string, unknown> };
    if (predicate(element.props?.[prop])) {
        return true;
    }

    return hasPropWhere(element.props?.children, prop, predicate);
};

const isBusy = (node: unknown): boolean =>
    hasPropWhere(
        node,
        'accessibilityState',
        (value) => (value as { busy?: boolean } | undefined)?.busy === true,
    );

const renderAsk = (
    options: { question?: string; preparation?: PreparationView | null; isSearching?: boolean } = {},
) =>
    PatientAskScreen({
        view: VIEW,
        question: options.question ?? 'their sister',
        isSearching: options.isSearching,
        preparation: options.preparation,
        onChangeQuestion: jest.fn(),
        onAsk: jest.fn(),
        onPickExample: jest.fn(),
        onBack: jest.fn(),
    });

describe('PatientAskScreen', () => {
    it('shows the heading, free question field, examples, search action and privacy note', () => {
        const element = expand(renderAsk());
        const texts = collectText(element);

        expect(texts).toContain(VIEW.title);
        expect(texts).toContain(VIEW.subtitle);
        expect(texts).toContain(LL.subjectSearch.exampleTheme());
        expect(texts).toContain(LL.subjectSearch.examplePerson());
        expect(texts).toContain(VIEW.privacyNote);
        expect(hasProp(element, 'placeholder', VIEW.placeholder)).toBe(true);
        expect(hasProp(element, 'label', VIEW.examplesLabel)).toBe(true);
        expect(texts).toContain(VIEW.searchActionLabel);
        expect(hasProp(element, 'backLabel', LL.shell.back())).toBe(true);
    });

    it('shows the partial preparation notice when encounters are still being prepared', () => {
        const reading = new PreparationView(
            LL.subjectSearch.readyMany({ ready: 9, total: 12 }),
            LL.subjectSearch.readyDetailMany({ remaining: 3 }),
        );
        const texts = collectText(expand(renderAsk({ preparation: reading })));

        expect(texts).toContain(reading.title);
        expect(texts).toContain(reading.body);
    });

    it('hides the preparation notice when every encounter is ready', () => {
        const texts = collectText(expand(renderAsk()));

        expect(texts).not.toContain(LL.subjectSearch.readyMany({ ready: 9, total: 12 }));
    });

    it('shows the search action busy while a search is running', () => {
        const element = expand(renderAsk({ isSearching: true }));

        expect(isBusy(element)).toBe(true);
    });

    it('leaves the search action idle when no search is running', () => {
        const element = expand(renderAsk({ isSearching: false }));

        expect(isBusy(element)).toBe(false);
    });
});
