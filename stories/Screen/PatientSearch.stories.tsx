import type { Meta, StoryObj } from '@storybook/react-native';
import dayjs from 'dayjs';
import type React from 'react';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '../../src/Entity';
import { Localization } from '../../src/Localization';
import {
    EncounterSearchResultCollection,
    PatientEvolution,
    SearchResult,
    SearchResultCollection,
    SearchResultProvenance,
    SearchResultScore,
} from '../../src/Retrieval';
import { PatientSearchScreen } from '../../src/Screen/PatientSearch/PatientSearchScreen';
import { DateFormatter } from '../../src/ViewModel/PatientSearch/DateFormatter';
import { EvolutionFormatter } from '../../src/ViewModel/PatientSearch/EvolutionFormatter';
import { NoticeFormatter } from '../../src/ViewModel/PatientSearch/NoticeFormatter';
import { SearchResultFormatter } from '../../src/ViewModel/PatientSearch/SearchResultFormatter';
import { SearchResultQuoteFormatter } from '../../src/ViewModel/PatientSearch/SearchResultQuoteFormatter';
import type { SampleContent } from '../../src/ViewModel/Preview/SampleContent';
import { ThemeFormatter } from '../../src/ViewModel/PatientSearch/ThemeFormatter';
import { StartFormatter } from '../../src/ViewModel/PatientSearch/StartFormatter';
import { PatientSearchScreenView } from '../../src/ViewModel/PatientSearch/Value/PatientSearchScreenView';
import type { PatientSearchView } from '../../src/ViewModel/PatientSearch/Value/PatientSearchView';
import type { PreparationView } from '../../src/ViewModel/PatientSearch/Value/PreparationView';
import { CompletedSearchView } from '../../src/ViewModel/PatientSearch/Value/CompletedSearchView';
import { ResultTab } from '../../src/ViewModel/PatientSearch/Value/ResultTab';

dayjs.extend(utc);

const localization = new Localization();
const dateFormatter = new DateFormatter(localization);
const startFormatter = new StartFormatter(localization, dateFormatter,
    new ThemeFormatter(localization, { isShown: () => true } as SampleContent),
);
const passageFormatter = new SearchResultFormatter(localization, dateFormatter, new SearchResultQuoteFormatter());
const evolutionFormatter = new EvolutionFormatter(localization, dateFormatter, passageFormatter);
const noticeFormatter = new NoticeFormatter(localization);

const ENCOUNTERS = [
    new Encounter({
        therapistId: 'therapist-1',
        uuid: 'enc-1',
        createdAt: dayjs.utc('2026-05-27T10:00:00Z'),
        totalDuration: 3_120_000,
    }),
    new Encounter({
        therapistId: 'therapist-1',
        uuid: 'enc-2',
        createdAt: dayjs.utc('2026-06-24T10:00:00Z'),
        totalDuration: 3_120_000,
    }),
    new Encounter({
        therapistId: 'therapist-1',
        uuid: 'enc-3',
        createdAt: dayjs.utc('2026-07-08T10:00:00Z'),
        totalDuration: 3_120_000,
    }),
    new Encounter({
        therapistId: 'therapist-1',
        uuid: 'enc-4',
        createdAt: dayjs.utc('2026-07-22T10:00:00Z'),
        totalDuration: 3_120_000,
    }),
    new Encounter({
        therapistId: 'therapist-1',
        uuid: 'enc-5',
        createdAt: dayjs.utc('2026-08-26T10:00:00Z'),
        totalDuration: 3_120_000,
    }),
    new Encounter({
        therapistId: 'therapist-1',
        uuid: 'enc-6',
        createdAt: dayjs.utc('2026-11-04T10:00:00Z'),
        totalDuration: 3_120_000,
    }),
];
const ENCOUNTER_MAP = new Map(ENCOUNTERS.map((encounter) => [encounter.getUuid(), encounter] as const));

const hitOf = (
    chunkId: string,
    encounterId: string,
    startMs: number,
    text: string,
    options: { isExactMatch?: boolean; speakerLabel?: string } = {},
): SearchResult =>
    new SearchResult(
        new SearchResultProvenance(chunkId, encounterId, startMs, startMs + 8_000),
        'patient-lotus',
        text,
        options.speakerLabel ?? 'patient',
        new SearchResultScore(options.isExactMatch ?? true, 0.8, 0.03),
    );

const HITS = [
    hitOf('chunk-1', 'enc-2', 252_000, 'We met on Sunday, it was tense.', { isExactMatch: true }),
    hitOf('chunk-2', 'enc-3', 134_000, 'My sister called me again.', { isExactMatch: false }),
    hitOf('chunk-3', 'enc-4', 461_000, 'She asked about the holidays.', { isExactMatch: false }),
    hitOf('chunk-4', 'enc-5', 305_000, 'We talked about my sister for a while.', { isExactMatch: true }),
    hitOf('chunk-5', 'enc-6', 520_000, 'It went better with her.', { isExactMatch: false }),
];

const START_VIEW = startFormatter.getStartView(ENCOUNTERS);
const PASSAGES_VIEW = passageFormatter.getSearchResultListView(new SearchResultCollection(HITS, 40, 5), ENCOUNTER_MAP, 'sister');
const EVOLUTION_VIEW = evolutionFormatter.getEvolutionView(
    new PatientEvolution(
        [
            new EncounterSearchResultCollection('enc-1', true, []),
            new EncounterSearchResultCollection('enc-2', true, HITS.slice(0, 1)),
            new EncounterSearchResultCollection('enc-3', true, []),
            new EncounterSearchResultCollection('enc-4', true, []),
            new EncounterSearchResultCollection('enc-5', true, HITS.slice(3, 4)),
            new EncounterSearchResultCollection('enc-6', false, []),
        ],
        5,
        6,
    ),
    ENCOUNTER_MAP,
    new Set(),
    'sister',
);
const RESULTS_VIEW = new CompletedSearchView(PASSAGES_VIEW, EVOLUTION_VIEW);

const renderSearch = (
    content: PatientSearchView,
    query = '',
    selectedTab = ResultTab.Passages,
    preparation: PreparationView | null = null,
): React.JSX.Element => (
    <PatientSearchScreen
        view={new PatientSearchScreenView('Subject Lotus', 'A word, a name, a theme', content, preparation)}
        query={query}
        selectedTab={selectedTab}
        isPassagesExpanded={false}
        isSearching={false}
        onOpenPassage={() => undefined}
        onSeePassages={() => undefined}
        onOpenModels={() => undefined}
        onRetry={() => undefined}
        onClear={() => undefined}
    />
);

const meta: Meta<typeof PatientSearchScreen> = {
    title: 'Screen/PatientSearch',
    component: PatientSearchScreen,
};

export default meta;
type Story = StoryObj<typeof PatientSearchScreen>;

export const Start: Story = { render: () => renderSearch(START_VIEW) };

export const Preparing: Story = {
    render: () => renderSearch(START_VIEW, '', ResultTab.Passages, noticeFormatter.getPreparingNotice()),
};

export const Passages: Story = { render: () => renderSearch(RESULTS_VIEW, 'sister') };

export const Evolution: Story = { render: () => renderSearch(RESULTS_VIEW, 'sister', ResultTab.Evolution) };

export const SingleEncounter: Story = {
    render: () => renderSearch(new CompletedSearchView(PASSAGES_VIEW, null), 'sister'),
};

export const NothingFound: Story = { render: () => renderSearch(noticeFormatter.getEmptyView(), 'sister') };

export const Failure: Story = { render: () => renderSearch(noticeFormatter.getFailureView(), 'sister') };

export const ModelUnavailable: Story = {
    render: () => renderSearch(noticeFormatter.getModelUnavailableView()),
};
