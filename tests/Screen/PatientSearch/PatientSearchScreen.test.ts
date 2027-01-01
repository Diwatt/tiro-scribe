import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterSearchResultCollection,
    PatientEvolution,
    SearchResult,
    SearchResultCollection,
    SearchResultProvenance,
    SearchResultScore,
    PatientIndexPreparation,
} from '@/Retrieval';
import { PatientSearchScreen } from '@/Screen/PatientSearch/PatientSearchScreen';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import { EvolutionFormatter } from '@/ViewModel/PatientSearch/EvolutionFormatter';
import { NoticeFormatter } from '@/ViewModel/PatientSearch/NoticeFormatter';
import { SearchResultFormatter } from '@/ViewModel/PatientSearch/SearchResultFormatter';
import { SearchResultQuoteFormatter } from '@/ViewModel/PatientSearch/SearchResultQuoteFormatter';
import type { ThemeFormatter } from '@/ViewModel/PatientSearch/ThemeFormatter';
import { StartFormatter } from '@/ViewModel/PatientSearch/StartFormatter';
import { LaunchView } from '@/ViewModel/PatientSearch/Synthesis/Value/LaunchView';
import { ProgressView } from '@/ViewModel/PatientSearch/Synthesis/Value/ProgressView';
import type { SynthesisView } from '@/ViewModel/PatientSearch/Synthesis/Value/SynthesisView';
import { PatientSearchScreenView } from '@/ViewModel/PatientSearch/Value/PatientSearchScreenView';
import type { PatientSearchView } from '@/ViewModel/PatientSearch/Value/PatientSearchView';
import type { PreparationView } from '@/ViewModel/PatientSearch/Value/PreparationView';
import { CompletedSearchView } from '@/ViewModel/PatientSearch/Value/CompletedSearchView';
import type { SearchResultQuote } from '@/ViewModel/PatientSearch/Value/SearchResultQuote';
import { ResultTab } from '@/ViewModel/PatientSearch/Value/ResultTab';

dayjs.extend(utc);

type Node = { type: unknown; props: Record<string, unknown> };

const localization = new Localization();
const LL = localization.getLL();
const dateFormatter = new DateFormatter(localization);
const passageFormatter = new SearchResultFormatter(localization, dateFormatter, new SearchResultQuoteFormatter());
const evolutionFormatter = new EvolutionFormatter(localization, dateFormatter, passageFormatter);
const noticeFormatter = new NoticeFormatter(localization);

const encounterOf = (uuid: string, iso: string): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, createdAt: dayjs.utc(iso) });

const ENCOUNTERS = [
    encounterOf('enc-1', '2026-06-24T10:00:00Z'),
    encounterOf('enc-2', '2026-07-08T10:00:00Z'),
    encounterOf('enc-3', '2026-11-04T10:00:00Z'),
];
const ENCOUNTERS_BY_ID = new Map(ENCOUNTERS.map((encounter) => [encounter.getUuid(), encounter] as const));
const HITS = [1, 2, 3, 4, 5].map(
    (index) =>
        new SearchResult(
            new SearchResultProvenance(
                `chunk-${index}`,
                index < 4 ? 'enc-1' : 'enc-3',
                60_000 * index,
                60_000 * index + 5_000,
            ),
            'patient-1',
            `SearchResult number ${index}`,
            'patient',
            new SearchResultScore(index === 1, 0.8, 0.03),
        ),
);
const PASSAGES = passageFormatter.getSearchResultListView(new SearchResultCollection(HITS, 40, 2), ENCOUNTERS_BY_ID);
const EVOLUTION = evolutionFormatter.getEvolutionView(
    new PatientEvolution(
        [
            new EncounterSearchResultCollection('enc-1', true, HITS.slice(0, 3)),
            new EncounterSearchResultCollection('enc-2', true, []),
            new EncounterSearchResultCollection('enc-3', false, []),
        ],
        2,
        3,
    ),
    ENCOUNTERS_BY_ID,
    new Set(),
);
const START = new StartFormatter(localization, dateFormatter, { getSection: () => null } as unknown as ThemeFormatter).getStartView(ENCOUNTERS);
const RESULTS = new CompletedSearchView(PASSAGES, EVOLUTION);

/** The screen's own components expand down to their props; the quote card stays whole. */
const isLeaf = (name: string): boolean =>
    name === 'SearchResultText' ||
    !(name.startsWith('Patient') || name.startsWith('CompletedSearch') || name.startsWith('SearchResult'));

const expand = (node: unknown): unknown => {
    if (Array.isArray(node)) {
        return node.map(expand);
    }
    if (node === null || typeof node !== 'object') {
        return node;
    }
    const element = node as Node;
    if (typeof element.type === 'function' && !isLeaf((element.type as { name: string }).name)) {
        return expand((element.type as (props: unknown) => unknown)(element.props));
    }

    return { ...element, props: { ...element.props, children: expand(element.props?.children) } };
};

const collect = (node: unknown): Node[] => {
    if (Array.isArray(node)) {
        return node.flatMap(collect);
    }
    if (node === null || typeof node !== 'object') {
        return [];
    }
    const element = node as Node;

    return [element, ...collect(element.props?.children)];
};

const render = (
    content: PatientSearchView,
    options: {
        selectedTab?: ResultTab;
        isPassagesExpanded?: boolean;
        isSearching?: boolean;
        preparation?: PreparationView | null;
        synthesis?: SynthesisView | null;
    } = {},
) => {
    const handlers = {
        onChangeQuery: jest.fn(),
        onClear: jest.fn(),
        onSearch: jest.fn(),
        onSelectTab: jest.fn(),
        onToggleExpanded: jest.fn(),
        onOpenPassage: jest.fn(),
        onSeePassages: jest.fn(),
        onOpenModels: jest.fn(),
        onRetry: jest.fn(),
        onBack: jest.fn(),
        onLaunchSynthesis: jest.fn(),
        onCancelSynthesis: jest.fn(),
        onUseSummaries: jest.fn(),
        onOpenSource: jest.fn(),
    };
    const nodes = collect(
        expand(
            PatientSearchScreen({
                view: new PatientSearchScreenView(
                    'Subject Lotus',
                    LL.patientSearch.placeholder(),
                    content,
                    options.preparation ?? null,
                ),
                query: 'sister',
                selectedTab: options.selectedTab ?? ResultTab.Passages,
                isPassagesExpanded: options.isPassagesExpanded ?? false,
                isSearching: options.isSearching ?? false,
                synthesis: options.synthesis ?? null,
                ...handlers,
            }),
        ),
    );
    const texts = nodes.flatMap((node) => {
        const children = node.props.children;

        return typeof children === 'string' ? [children] : [];
    });
    const find = (name: string, value: unknown): Record<string, unknown> | null =>
        nodes.find((node) => node.props[name] === value)?.props ?? null;
    const press = (label: string): void => {
        const target =
            find('label', label) ??
            nodes.find((node) => node.props.onPress !== undefined && collect(node).some((child) => child.props.children === label))
                ?.props;
        (target?.onPress as () => void)();
    };
    const quotes = nodes.flatMap((node) =>
        node.props.quote === undefined
            ? []
            : [
                  (node.props.quote as SearchResultQuote).collapsed
                      .map((segment) => segment.text)
                      .join(''),
              ],
    );
    const findSynthesisIndex = (): number =>
        nodes.findIndex(
            (node) => typeof node.type === 'function' && (node.type as { name: string }).name === 'SynthesisSection',
        );
    const findTitleIndex = (title: string): number => nodes.findIndex((node) => node.props.children === title);

    return { ...handlers, texts, find, press, quotes, findSynthesisIndex, findTitleIndex };
};

const quoteOf = (index: number): string => LL.patientSearch.quote({ text: `SearchResult number ${index}` });

describe('PatientSearchScreen', () => {
    it('names the subject on the way back', () => {
        const { find, onBack } = render(START);

        expect(find('backLabel', 'Subject Lotus')?.onBack).toBe(onBack);
    });

    it('starts with the heading and searches a suggestion on tap', () => {
        const { texts, press, onSearch } = render(START);

        press(LL.patientSearch.suggestionWork());

        expect(texts).toContain(LL.patientSearch.title());
        expect(texts).toContain(LL.patientSearch.privacyNote());
        expect(onSearch).toHaveBeenCalledWith(LL.patientSearch.suggestionWork());
    });

    it.each([
        ['start', START],
        ['results', RESULTS],
        ['notice', noticeFormatter.getEmptyView()],
    ])('keeps the field on top of the %s', (_, content) => {
        const { find, onSearch, onClear } = render(content, { isSearching: true });
        const field = find('placeholder', LL.patientSearch.placeholder());

        (field?.onSubmitEditing as () => void)();

        expect(field).toMatchObject({ value: 'sister', isBusy: true, isDisabled: false, onClear });
        expect(onSearch).toHaveBeenCalledWith('sister');
    });

    it('shows the preparation on one line', () => {
        const preparation = noticeFormatter.getPreparationNotice(new PatientIndexPreparation(true, 9, 12));

        const { texts } = render(START, { preparation });

        expect(texts).toContain(LL.patientSearch.partialMany({ ready: 9, total: 12 }));
    });

    it('lists three passages, then the others on demand', () => {
        const collapsed = render(RESULTS);
        const expanded = render(RESULTS, { isPassagesExpanded: true });
        const remainingLabel = LL.patientSearch.seeOtherPassages({ count: 2 });

        collapsed.press(remainingLabel);

        expect(collapsed.texts).toContain(PASSAGES.title);
        expect(collapsed.quotes).toEqual([1, 2, 3].map(quoteOf));
        expect(collapsed.onToggleExpanded).toHaveBeenCalledTimes(1);
        expect(expanded.quotes).toHaveLength(5);
        expect(expanded.find('label', remainingLabel)).toBeNull();
    });

    it('sets the exact word apart as a tag and the close meaning as plain text', () => {
        const { find, texts } = render(RESULTS);

        expect(find('label', LL.patientSearch.exactMatch())).not.toBeNull();
        expect(find('label', LL.patientSearch.nearMeaning())).toBeNull();
        expect(texts).toContain(LL.patientSearch.nearMeaning());
    });

    it('opens a passage at its time', () => {
        const { press, onOpenPassage } = render(RESULTS);

        press(LL.patientSearch.openAt({ time: '02:00' }));

        expect(onOpenPassage).toHaveBeenCalledWith(PASSAGES.passages[1]);
    });

    it('switches between the two readings', () => {
        const { find, onSelectTab } = render(RESULTS);
        const tabs = find('label', LL.patientSearch.tabs());

        (tabs?.onChange as (index: number) => void)(1);

        expect(tabs?.selectedIndex).toBe(0);
        expect(onSelectTab).toHaveBeenCalledWith(ResultTab.Evolution);
    });

    it('reads the encounters in date order with their absences and pending ones', () => {
        const { texts, quotes, press, onSeePassages } = render(RESULTS, { selectedTab: ResultTab.Evolution });

        press(LL.patientSearch.seePassages({ count: 3 }));

        expect(texts).toContain(EVOLUTION.title);
        expect(quotes).toEqual([quoteOf(1)]);
        expect(texts.some((text) => text.endsWith(LL.patientSearch.absentOne()))).toBe(true);
        expect(texts.some((text) => text.endsWith(LL.patientSearch.notReady()))).toBe(true);
        expect(onSeePassages).toHaveBeenCalledWith('enc-1');
    });

    it('has no tabs for a single encounter', () => {
        const { find, quotes } = render(new CompletedSearchView(PASSAGES, null), { selectedTab: ResultTab.Evolution });

        expect(find('label', LL.patientSearch.tabs())).toBeNull();
        expect(quotes).toHaveLength(3);
    });

    it('offers no action when nothing is found', () => {
        const { texts, find } = render(noticeFormatter.getEmptyView());

        expect(texts).toContain(LL.patientSearch.emptyBody());
        expect(find('label', LL.shell.retry())).toBeNull();
    });

    it('retries after a failure', () => {
        const { press, onRetry } = render(noticeFormatter.getFailureView());

        press(LL.shell.retry());

        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('turns the field off and leads to the models when the model is missing', () => {
        const { find, press, onOpenModels, onRetry } = render(noticeFormatter.getModelUnavailableView());

        press(LL.patientSearch.openModels());

        expect(find('placeholder', LL.patientSearch.placeholder())?.isDisabled).toBe(true);
        expect(onOpenModels).toHaveBeenCalledTimes(1);
        expect(onRetry).not.toHaveBeenCalled();
    });

    it('shows the synthesis above the results once it is under way', () => {
        const { findSynthesisIndex, findTitleIndex } = render(RESULTS, {
            synthesis: new ProgressView('Writing', 'Keep reading'),
        });

        expect(findSynthesisIndex()).toBeGreaterThanOrEqual(0);
        expect(findSynthesisIndex()).toBeLessThan(findTitleIndex(PASSAGES.title));
    });

    it('hands the offered synthesis to the passages tab before it launches', () => {
        const { findSynthesisIndex, findTitleIndex } = render(RESULTS, {
            synthesis: new LaunchView('Offer', 'Basis', true),
        });

        expect(findSynthesisIndex()).toBeGreaterThan(findTitleIndex(PASSAGES.title));
    });

    it('offers the synthesis from an empty result without drawing it', () => {
        const { findSynthesisIndex, press, onLaunchSynthesis } = render(noticeFormatter.getEmptyView(), {
            synthesis: new LaunchView('Offer', 'Basis', true),
        });

        press(LL.synthesis.startFromSummaries());

        expect(findSynthesisIndex()).toBe(-1);
        expect(onLaunchSynthesis).toHaveBeenCalledTimes(1);
    });

    it('shows the synthesis under an empty result once launched', () => {
        const emptyNotice = noticeFormatter.getEmptyView();
        const { findSynthesisIndex, findTitleIndex } = render(emptyNotice, {
            synthesis: new ProgressView('Writing', 'Keep reading'),
        });

        expect(findSynthesisIndex()).toBeGreaterThan(findTitleIndex(emptyNotice.title));
    });

    it('never draws the synthesis under a failure', () => {
        const { findSynthesisIndex } = render(noticeFormatter.getFailureView(), {
            synthesis: new ProgressView('Writing', 'Keep reading'),
        });

        expect(findSynthesisIndex()).toBe(-1);
    });
});
