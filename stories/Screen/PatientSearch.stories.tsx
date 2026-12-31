import type { Meta, StoryObj } from '@storybook/react-native';
import dayjs from 'dayjs';
import type React from 'react';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '../../src/Entity';
import { Localization } from '../../src/Localization';
import {
    EncounterThemePresence,
    EvolutionSearchResult,
    TranscriptSearchHit,
    TranscriptSearchResult,
} from '../../src/Retrieval';
import { PatientSearchScreen } from '../../src/Screen/PatientSearch/PatientSearchScreen';
import { DateFormatter } from '../../src/ViewModel/PatientSearch/DateFormatter';
import { EvolutionFormatter } from '../../src/ViewModel/PatientSearch/EvolutionFormatter';
import { NoticeFormatter } from '../../src/ViewModel/PatientSearch/NoticeFormatter';
import { PassageFormatter } from '../../src/ViewModel/PatientSearch/PassageFormatter';
import type { SampleContent } from '../../src/ViewModel/Preview/SampleContent';
import { ThemeFormatter } from '../../src/ViewModel/PatientSearch/ThemeFormatter';
import { StartFormatter } from '../../src/ViewModel/PatientSearch/StartFormatter';
import { PatientSearchScreenView } from '../../src/ViewModel/PatientSearch/Value/PatientSearchScreenView';
import type { PatientSearchView } from '../../src/ViewModel/PatientSearch/Value/PatientSearchView';
import type { PreparationView } from '../../src/ViewModel/PatientSearch/Value/PreparationView';
import { ResultsView } from '../../src/ViewModel/PatientSearch/Value/ResultsView';
import { ResultTab } from '../../src/ViewModel/PatientSearch/Value/ResultTab';

dayjs.extend(utc);

const localization = new Localization();
const dateFormatter = new DateFormatter(localization);
const startFormatter = new StartFormatter(localization, dateFormatter,
    new ThemeFormatter(localization, { isShown: () => true } as SampleContent),
);
const passageFormatter = new PassageFormatter(localization, dateFormatter);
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
): TranscriptSearchHit =>
    new TranscriptSearchHit(
        chunkId,
        encounterId,
        'patient-lotus',
        startMs,
        startMs + 8_000,
        text,
        options.speakerLabel ?? 'patient',
        options.isExactMatch ?? true,
        0.8,
        0.03,
    );

const HITS = [
    hitOf('chunk-1', 'enc-2', 252_000, 'We met on Sunday, it was tense.', { isExactMatch: true }),
    hitOf('chunk-2', 'enc-3', 134_000, 'My sister called me again.', { isExactMatch: false }),
    hitOf('chunk-3', 'enc-4', 461_000, 'She asked about the holidays.', { isExactMatch: false }),
    hitOf('chunk-4', 'enc-5', 305_000, 'We talked about my sister for a while.', { isExactMatch: true }),
    hitOf('chunk-5', 'enc-6', 520_000, 'It went better with her.', { isExactMatch: false }),
];

const START_VIEW = startFormatter.getStartView(ENCOUNTERS);
const PASSAGES_VIEW = passageFormatter.getPassagesView(new TranscriptSearchResult(HITS, 40, 5), ENCOUNTER_MAP);
const EVOLUTION_VIEW = evolutionFormatter.getEvolutionView(
    new EvolutionSearchResult(
        [
            new EncounterThemePresence('enc-1', true, 0.1, false, null, 0),
            new EncounterThemePresence('enc-2', true, 0.8, true, HITS[0] as TranscriptSearchHit, 2),
            new EncounterThemePresence('enc-3', true, 0.1, false, null, 0),
            new EncounterThemePresence('enc-4', true, 0.2, false, null, 0),
            new EncounterThemePresence('enc-5', true, 0.7, true, HITS[3] as TranscriptSearchHit, 1),
            new EncounterThemePresence('enc-6', false, 0, false, null, 0),
        ],
        5,
        6,
    ),
    ENCOUNTER_MAP,
    new Map(),
);
const RESULTS_VIEW = new ResultsView(PASSAGES_VIEW, EVOLUTION_VIEW);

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
    render: () => renderSearch(new ResultsView(PASSAGES_VIEW, null), 'sister'),
};

export const NothingFound: Story = { render: () => renderSearch(noticeFormatter.getEmptyView(), 'sister') };

export const Failure: Story = { render: () => renderSearch(noticeFormatter.getFailureView(), 'sister') };

export const ModelUnavailable: Story = {
    render: () => renderSearch(noticeFormatter.getModelUnavailableView()),
};
