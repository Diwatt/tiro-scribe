import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import { TranscriptSearchHit, TranscriptSearchResult } from '@/Retrieval';
import { SubjectPassagesScreen } from '@/Screen/SubjectSearch/SubjectPassagesScreen';
import { SubjectPreparationView } from '@/ViewModel/SubjectSearch/Value/SubjectPreparationView';
import { SubjectDateFormatter } from '@/ViewModel/SubjectSearch/SubjectDateFormatter';
import { SubjectPassageFormatter } from '@/ViewModel/SubjectSearch/SubjectPassageFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const display = new SubjectPassageFormatter(localization, new SubjectDateFormatter(localization));
const ENCOUNTERS = new Map([
    ['enc-1', new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', createdAt: dayjs.utc('2026-06-24T10:00:00Z') })],
    ['enc-2', new Encounter({ therapistId: 'therapist-1', uuid: 'enc-2', createdAt: dayjs.utc('2026-11-04T10:00:00Z') })],
]);

const hitOf = (index: number, options: { encounterId?: string; isExactMatch?: boolean } = {}): TranscriptSearchHit =>
    new TranscriptSearchHit(
        `chunk-${index}`,
        options.encounterId ?? 'enc-1',
        'patient-1',
        60_000 * index,
        60_000 * index + 5_000,
        `Passage number ${index}`,
        'patient',
        options.isExactMatch ?? index === 1,
        0.8,
        0.03,
    );

const HITS = [
    hitOf(1, { isExactMatch: true }),
    hitOf(2, { isExactMatch: false }),
    hitOf(3, { isExactMatch: false }),
    hitOf(4, { encounterId: 'enc-2', isExactMatch: true }),
    hitOf(5, { encounterId: 'enc-2', isExactMatch: false }),
];
const VIEW = display.getPassagesView(
    'their sister',
    new TranscriptSearchResult(HITS, 40, 2),
    ENCOUNTERS,
);

const EXPANDABLE = new Set(['SubjectPassageCard', 'SubjectPreparationNotice', 'PillButton', 'Tag']);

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

const renderPassages = (options: { isExpanded?: boolean; preparation?: SubjectPreparationView | null } = {}) =>
    SubjectPassagesScreen({
        view: VIEW,
        isExpanded: options.isExpanded,
        preparation: options.preparation,
        onToggleExpanded: jest.fn(),
        onOpenPassage: jest.fn(),
        onOpenEvolution: jest.fn(),
        onBack: jest.fn(),
    });

describe('SubjectPassagesScreen', () => {
    it('shows the question bubble, the code-counted summary and the first three passages', () => {
        const element = expand(renderPassages());
        const texts = collectText(element);

        expect(texts).toContain('their sister');
        expect(texts).toContain(VIEW.summary);
        expect(texts).toContain(VIEW.intro);
        expect(texts).toContain('Passage number 1');
        expect(texts).toContain('Passage number 2');
        expect(texts).toContain('Passage number 3');
        expect(texts).not.toContain('Passage number 4');
        expect(texts).not.toContain('Passage number 5');
        expect(texts).toContain(LL.subjectSearch.seeOtherPassages({ count: 2 }));
    });

    it('shows every passage once expanded and hides the remaining action', () => {
        const element = expand(renderPassages({ isExpanded: true }));
        const texts = collectText(element);

        expect(texts).toContain('Passage number 4');
        expect(texts).toContain('Passage number 5');
        expect(texts).not.toContain(LL.subjectSearch.seeOtherPassages({ count: 2 }));
    });

    it('distinguishes the exact word badge from the close meaning badge', () => {
        const texts = collectText(expand(renderPassages()));

        expect(texts).toContain(LL.subjectSearch.exactMatch());
        expect(texts).toContain(LL.subjectSearch.nearMeaning());
    });

    it('offers opening the passage in the encounter and the chronological evolution', () => {
        const texts = collectText(expand(renderPassages()));

        expect(texts).toContain(LL.subjectSearch.openInEncounter());
        expect(texts).toContain(LL.subjectSearch.evolutionAction());
        expect(texts).toContain(VIEW.privacyNote);
    });

    it('shows the partial preparation notice when passed', () => {
        const reading = new SubjectPreparationView(
            LL.subjectSearch.readyMany({ ready: 8, total: 12 }),
            LL.subjectSearch.readyDetailMany({ remaining: 4 }),
        );
        const texts = collectText(expand(renderPassages({ preparation: reading })));

        expect(texts).toContain(reading.title);
        expect(texts).toContain(reading.body);
    });
});
