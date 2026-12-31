import type { Meta, StoryObj } from '@storybook/react-native';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Localization } from '../../src/Localization';
import {
    EncounterComparabilityIssue,
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryBand,
    VoiceHistoryPoint,
    VoiceHistorySeries,
} from '../../src/Pipeline';
import { NamedPatient } from '../../src/Entity';
import { EncounterHeadingFormatter } from '../../src/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '../../src/ViewModel/Wording/PatientFormatter';
import { VoiceHistoryPresenter } from '../../src/ViewModel/Voice/History/VoiceHistoryPresenter';
import { LoadFailureScreen } from '../../src/Screen/LoadFailureScreen';
import { VoiceHistoryScreen } from '../../src/Screen/Voice/VoiceHistoryScreen';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const patientFormatter = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const display = new VoiceHistoryPresenter(localization, patientFormatter);
const SUBJECT = new NamedPatient('patient-2', 'Subject 2');

const pointOf = (
    encounterId: string,
    iso: string,
    value: number | null,
    options: {
        isExcluded?: boolean;
        exclusionReason?: EncounterComparabilityIssue | null;
        isCurrentEncounter?: boolean;
    } = {},
): VoiceHistoryPoint =>
    new VoiceHistoryPoint(
        encounterId,
        dayjs.utc(iso),
        value,
        options.isExcluded ?? false,
        options.exclusionReason ?? null,
        options.isCurrentEncounter ?? false,
    );

const viewOf = (series: VoiceHistorySeries[], status: HabitStatus) =>
    display.getView(
        SUBJECT,
        new VoiceHistory(new Map(series.map((entry) => [entry.kind, entry])), status, 'enc-current'),
    );

const ESTABLISHED = viewOf(
    [
        new VoiceHistorySeries(
            ProsodyMeasureKind.MedianPitch,
            [
                pointOf('enc-1', '2026-09-02T10:00:00Z', 154),
                pointOf('enc-2', '2026-09-09T10:00:00Z', 158),
                pointOf('enc-3', '2026-09-16T10:00:00Z', 186, { isCurrentEncounter: true }),
            ],
            new VoiceHistoryBand(150, 170),
        ),
        new VoiceHistorySeries(
            ProsodyMeasureKind.LongPauses,
            [
                pointOf('enc-1', '2026-09-02T10:00:00Z', 1.2),
                pointOf('enc-2', '2026-09-09T10:00:00Z', 1.4),
                pointOf('enc-3', '2026-09-16T10:00:00Z', 1.3, { isCurrentEncounter: true }),
            ],
            new VoiceHistoryBand(1.1, 1.5),
        ),
    ],
    new HabitStatus(5, 32, true),
);

const EXCLUDED = viewOf(
    [
        new VoiceHistorySeries(
            ProsodyMeasureKind.MedianPitch,
            [
                pointOf('enc-1', '2026-09-02T10:00:00Z', 154),
                pointOf('enc-2', '2026-09-09T10:00:00Z', 160, {
                    isExcluded: true,
                    exclusionReason: EncounterComparabilityIssue.NoisyRoom,
                }),
                pointOf('enc-3', '2026-09-16T10:00:00Z', 166, {
                    isExcluded: true,
                    exclusionReason: EncounterComparabilityIssue.NotEnoughSpeech,
                    isCurrentEncounter: true,
                }),
            ],
            new VoiceHistoryBand(150, 170),
        ),
    ],
    new HabitStatus(5, 30, true),
);

const BUILDING = viewOf(
    [
        new VoiceHistorySeries(
            ProsodyMeasureKind.MedianPitch,
            [
                pointOf('enc-1', '2026-09-02T10:00:00Z', 154, { isCurrentEncounter: true }),
                pointOf('enc-2', '2026-09-09T10:00:00Z', 160),
            ],
            null,
        ),
    ],
    new HabitStatus(2, 28, true),
);

const meta: Meta<typeof VoiceHistoryScreen> = {
    title: 'Screen/VoiceHistory',
    component: VoiceHistoryScreen,
};

export default meta;
type Story = StoryObj<typeof VoiceHistoryScreen>;

export const EstablishedHabit: Story = {
    render: () => <VoiceHistoryScreen view={ESTABLISHED} selectedKind={ProsodyMeasureKind.MedianPitch} />,
};

export const WithExcludedEncounters: Story = {
    render: () => <VoiceHistoryScreen view={EXCLUDED} selectedKind={ProsodyMeasureKind.MedianPitch} />,
};

export const NotEnoughEncounters: Story = {
    render: () => <VoiceHistoryScreen view={BUILDING} selectedKind={ProsodyMeasureKind.MedianPitch} />,
};

export const Error: Story = {
    render: () => (
        <LoadFailureScreen message={LL.voiceHistory.loadFailed()} onRetry={() => undefined} onBack={() => undefined} />
    ),
};
