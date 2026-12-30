import type { Meta, StoryObj } from '@storybook/react-native';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '../../src/Entity';
import { Localization } from '../../src/Localization';
import {
    EncounterThemePresence,
    EvolutionSearchResult,
    TranscriptSearchHit,
    TranscriptSearchResult,
} from '../../src/Retrieval';
import { SubjectAskScreen } from '../../src/Screen/SubjectSearch/SubjectAskScreen';
import { SubjectEvolutionScreen } from '../../src/Screen/SubjectSearch/SubjectEvolutionScreen';
import { SubjectNoticeScreen } from '../../src/Screen/SubjectSearch/SubjectNoticeScreen';
import { SubjectPassagesScreen } from '../../src/Screen/SubjectSearch/SubjectPassagesScreen';
import { SubjectAskFormatter } from '../../src/ViewModel/SubjectSearch/SubjectAskFormatter';
import { SubjectDateFormatter } from '../../src/ViewModel/SubjectSearch/SubjectDateFormatter';
import { SubjectEvolutionFormatter } from '../../src/ViewModel/SubjectSearch/SubjectEvolutionFormatter';
import { SubjectNoticeFormatter } from '../../src/ViewModel/SubjectSearch/SubjectNoticeFormatter';
import { SubjectPassageFormatter } from '../../src/ViewModel/SubjectSearch/SubjectPassageFormatter';

dayjs.extend(utc);

const localization = new Localization();
const dateFormatter = new SubjectDateFormatter(localization);
const askFormatter = new SubjectAskFormatter(localization, dateFormatter);
const passageFormatter = new SubjectPassageFormatter(localization, dateFormatter);
const evolutionFormatter = new SubjectEvolutionFormatter(localization, dateFormatter, passageFormatter);
const noticeFormatter = new SubjectNoticeFormatter(localization);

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

const ASK_VIEW = askFormatter.getAskView(ENCOUNTERS);
const PASSAGES_VIEW = passageFormatter.getPassagesView(
    'How has the relationship with their sister changed?',
    new TranscriptSearchResult(HITS, 40, 5),
    ENCOUNTER_MAP,
);
const EVOLUTION_VIEW = evolutionFormatter.getEvolutionView(
    'their sister',
    new EvolutionSearchResult(
        [
            new EncounterThemePresence('enc-1', true, 0.1, false, null, 0),
            new EncounterThemePresence('enc-2', true, 0.8, true, HITS[0] as TranscriptSearchHit, 2),
            new EncounterThemePresence('enc-3', true, 0.1, false, null, 0),
            new EncounterThemePresence('enc-4', true, 0.2, false, null, 0),
            new EncounterThemePresence('enc-5', true, 0.7, true, HITS[3] as TranscriptSearchHit, 1),
            new EncounterThemePresence('enc-6', true, 0.1, false, null, 0),
        ],
        6,
        6,
    ),
    ENCOUNTER_MAP,
);

const meta: Meta<typeof SubjectAskScreen> = {
    title: 'Screen/SubjectSearch',
    component: SubjectAskScreen,
};

export default meta;
type Story = StoryObj<typeof SubjectAskScreen>;

export const Ask: Story = {
    render: () => (
        <SubjectAskScreen
            view={ASK_VIEW}
            question=""
            onChangeQuestion={() => undefined}
            onAsk={() => undefined}
            onPickExample={() => undefined}
            onBack={() => undefined}
        />
    ),
};

export const Passages: Story = {
    render: () => (
        <SubjectPassagesScreen
            view={PASSAGES_VIEW}
            isExpanded={false}
            onToggleExpanded={() => undefined}
            onOpenPassage={() => undefined}
            onOpenEvolution={() => undefined}
            onBack={() => undefined}
        />
    ),
};

export const Evolution: Story = {
    render: () => (
        <SubjectEvolutionScreen
            view={EVOLUTION_VIEW}
            onOpenPassage={() => undefined}
            onOpenEncounterPassages={() => undefined}
            onBack={() => undefined}
        />
    ),
};

export const Preparing: Story = {
    render: () => (
        <SubjectNoticeScreen view={noticeFormatter.getPreparingView()} onBack={() => undefined} />
    ),
};

export const NothingFound: Story = {
    render: () => (
        <SubjectNoticeScreen view={noticeFormatter.getEmptyView(12)} onBack={() => undefined} />
    ),
};

export const SingleEncounter: Story = {
    render: () => (
        <SubjectNoticeScreen view={noticeFormatter.getSingleEncounterView()} onBack={() => undefined} />
    ),
};

export const Failure: Story = {
    render: () => (
        <SubjectNoticeScreen
            view={noticeFormatter.getFailureView()}
            onPrimaryAction={() => undefined}
            onBack={() => undefined}
        />
    ),
};
