import type { Meta, StoryObj } from '@storybook/react-native';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Localization } from '../../src/Localization';
import {
    EncounterComparabilityIssue,
    HabitRange,
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryValue,
    VoiceHistorySeries,
} from '../../src/Pipeline';
import { NamedPatient } from '../../src/Entity';
import { EncounterHeadingFormatter } from '../../src/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '../../src/ViewModel/Wording/PatientFormatter';
import { VoiceAspect } from '../../src/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { EarlierEncounterFormatter } from '../../src/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '../../src/ViewModel/Voice/History/EarlierValueComparator';
import { VoiceHistoryPresenter } from '../../src/ViewModel/Voice/History/VoiceHistoryPresenter';
import { LoadFailureScreen } from '../../src/Screen/LoadFailureScreen';
import { VoiceHistoryScreen } from '../../src/Screen/Voice/VoiceHistoryScreen';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const patientFormatter = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const display = new VoiceHistoryPresenter(
    localization,
    patientFormatter,
    new EarlierEncounterFormatter(localization),
    new EarlierValueComparator(),
);
const PATIENT = new NamedPatient('patient-2', 'Subject 2');

/** One invented point a week from 2 September, the last one being the read encounter. */
const seriesOf = (
    kind: ProsodyMeasureKind,
    values: readonly number[],
    band: HabitRange | null,
    excludedIndexes: readonly number[] = [],
): VoiceHistorySeries =>
    new VoiceHistorySeries(
        kind,
        values.map((value, index) => {
            const isExcluded = excludedIndexes.includes(index);

            return new VoiceHistoryValue(
                `enc-${index + 1}`,
                dayjs.utc('2026-09-02T10:00:00Z').add(index * 7, 'day'),
                value,
                isExcluded,
                isExcluded ? EncounterComparabilityIssue.NoisyRoom : null,
                index === values.length - 1,
            );
        }),
        band,
    );

const viewOf = (series: VoiceHistorySeries[], status: HabitStatus) =>
    display.getView(
        PATIENT,
        new VoiceHistory(new Map(series.map((entry) => [entry.kind, entry])), status, 'enc-current'),
    );

const ESTABLISHED = viewOf(
    [
        seriesOf(
            ProsodyMeasureKind.MedianPitch,
            [154, 158, 150, 155, 149, 190, 153, 156, 154, 160, 182, 184, 120, 186],
            new HabitRange(140, 170, 155, 4.05),
            [5, 12],
        ),
        seriesOf(
            ProsodyMeasureKind.LongPauses,
            [0.8, 0.7, 0.9, 0.8, 0.7, 2, 0.9, 0.8, 0.7, 0.9, 1, 1.7, 2, 1.8],
            new HabitRange(0.4, 1.3, 0.85, 0.122),
            [5, 12],
        ),
        seriesOf(
            ProsodyMeasureKind.ArticulationRate,
            [4.6, 4.5, 4.7, 4.6, 4.8, 4, 4.5, 4.6, 4.7, 4.6, 4.5, 4.7, 4, 4.6],
            new HabitRange(3.9, 5.3, 4.6, 0.189),
            [5, 12],
        ),
        seriesOf(
            ProsodyMeasureKind.VoicePeriodicity,
            [12, 12.3, 11.9, 12.1, 12.4, 8, 12, 12.2, 11.8, 12.1, 12, 12.3, 9, 12.1],
            new HabitRange(10.5, 13.5, 12, 0.405),
            [5, 12],
        ),
    ],
    new HabitStatus(10, 32, true),
);

const LEARNING = viewOf(
    [
        seriesOf(ProsodyMeasureKind.MedianPitch, [104, 140, 108, 106, 110, 119], null, [1]),
        seriesOf(ProsodyMeasureKind.ArticulationRate, [4.4, 5, 4.7, 4.5, 4.9, 4.8], null, [1]),
        seriesOf(ProsodyMeasureKind.LongPauses, [0, 1, 0, 0, 0, 0], null, [1]),
        seriesOf(ProsodyMeasureKind.VoicePeriodicity, [12.2, 9, 11.8, 12.1, 11.9, 12], null, [1]),
    ],
    new HabitStatus(4, 30, true),
);

const FIRST = viewOf([seriesOf(ProsodyMeasureKind.MedianPitch, [154, 160], null)], new HabitStatus(1, 28, true));

const SET_ASIDE = viewOf(
    [seriesOf(ProsodyMeasureKind.MedianPitch, [154, 150, 158, 190], null, [3])],
    new HabitStatus(0, 30, true),
);

const meta: Meta<typeof VoiceHistoryScreen> = {
    title: 'Screen/VoiceHistory',
    component: VoiceHistoryScreen,
};

export default meta;
type Story = StoryObj<typeof VoiceHistoryScreen>;

export const EstablishedHabit: Story = {
    render: () => <VoiceHistoryScreen view={ESTABLISHED} selectedAspect={null} />,
};

export const NotEnoughEncounters: Story = {
    render: () => <VoiceHistoryScreen view={LEARNING} selectedAspect={null} />,
};

export const FirstEncounters: Story = {
    render: () => <VoiceHistoryScreen view={FIRST} selectedAspect={null} />,
};

export const SetAsideEncounter: Story = {
    render: () => <VoiceHistoryScreen view={SET_ASIDE} selectedAspect={null} />,
};

export const OpenedAspect: Story = {
    render: () => <VoiceHistoryScreen view={LEARNING} selectedAspect={VoiceAspect.Pitch} />,
};

export const Error: Story = {
    render: () => (
        <LoadFailureScreen message={LL.voiceHistory.loadFailed()} onRetry={() => undefined} onBack={() => undefined} />
    ),
};
