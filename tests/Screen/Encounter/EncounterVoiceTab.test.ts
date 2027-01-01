import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { NamedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import {
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    HabitRange,
    VoiceHistoryValue,
    VoiceHistorySeries,
} from '@/Pipeline';
import { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ComparedVoiceView';
import { EarlierComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/EarlierComparisonView';
import { HabitBasis } from '@/ViewModel/Encounter/Sheet/Voice/Value/HabitBasis';
import { ChangeExplanationView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ChangeExplanationView';
import { RecentMarkListView } from '@/ViewModel/Encounter/Sheet/Voice/Value/RecentMarkListView';
import { ShiftHeadingView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ShiftHeadingView';
import { VoiceChangeView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceChangeView';
import { BeforeAfterView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BeforeAfterView';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceGapView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapView';
import { VoiceHeadline } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { EncounterVoiceTab } from '@/Screen/Encounter/Sheet/EncounterVoiceTab';
import { VoiceChangeExplanation } from '@/Screen/Encounter/Voice/VoiceChangeExplanation';
import { VoiceComparedOverview } from '@/Screen/Encounter/Voice/VoiceComparedOverview';
import { VoiceHistoryLink } from '@/Screen/Encounter/Voice/VoiceHistoryLink';
import { VoiceEarlierOverview } from '@/Screen/Encounter/Voice/VoiceEarlierOverview';
import { VoiceAspectExplanation } from '@/Screen/Voice/VoiceAspectExplanation';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';

dayjs.extend(utc);

const localization = new Localization();
const patientFormatter = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const display = new VoiceHistoryPresenter(
    localization,
    patientFormatter,
    new EarlierEncounterFormatter(localization),
    new EarlierValueComparator(),
);
const PATIENT = new NamedPatient('patient-2', 'Sujet 2');

const changeOf = (kind: ProsodyMeasureKind): VoiceChangeView =>
    new VoiceChangeView(
        new ShiftHeadingView(kind, 'Voix plus aiguë', 'cette séance'),
        new BeforeAfterView('160', '186', 'Hz'),
        new VoiceGapView(VoiceGapLevel.Slight, 'léger'),
        new RecentMarkListView([], 'Hors de son habitude à cette séance.', '0 des 0 dernières séances hors de son habitude'),
        new ChangeExplanationView(
            'La hauteur habituelle de sa voix.',
            'Aujourd’hui 186 Hz, d’habitude autour de 160 Hz.',
            [],
        ),
    );

const comparisonOf = (changes: readonly VoiceChangeView[]): ComparedVoiceView =>
    new ComparedVoiceView(
        changes,
        [],
        new VoiceHeadline('Sa voix est stable.', null, true),
        new HabitBasis(5, 30, 0),
        [],
    );

const buildingOf = (): BuildingVoiceView =>
    new BuildingVoiceView(
        new EarlierEncounterFormatter(localization).getHabitProgress(new HabitStatus(3, 24, true)),
        null,
        new VoiceHeadline('Sa voix ressemble à ses séances d’avant.', null, true),
        new EarlierComparisonView([], []),
        [],
    );

const viewOf = (kind: ProsodyMeasureKind) =>
    display.getView(
        PATIENT,
        new VoiceHistory(
            new Map([
                [
                    kind,
                    new VoiceHistorySeries(
                        kind,
                        [
                            new VoiceHistoryValue(
                                'enc-1',
                                dayjs.utc('2026-09-02T10:00:00Z'),
                                154,
                                false,
                                null,
                                true,
                            ),
                        ],
                        new HabitRange(150, 170, 160, 2.7),
                    ),
                ],
            ]),
            new HabitStatus(5, 30, true),
            'enc-1',
        ),
    );

describe('EncounterVoiceTab voice history', () => {
    it('shows the earlier-encounter overview while the habit is learned', () => {
        const onOpen = jest.fn();
        const onSelect = jest.fn();
        const view = buildingOf();
        const element = EncounterVoiceTab({
            view,
            selectedKind: null,
            onSelectChange: onSelect,
            onOpenVoiceHistory: onOpen,
        });
        const overview = element as unknown as { type: unknown; props: Record<string, unknown> };

        expect(overview.type).toBe(VoiceEarlierOverview);
        expect(overview.props.view).toBe(view);
        expect(overview.props.onSelect).toBe(onSelect);
        expect(overview.props.onOpenVoiceHistory).toBe(onOpen);
    });

    it('opens the aspect of the selected measure while the habit is learned', () => {
        const history = viewOf(ProsodyMeasureKind.MedianPitch);
        const onClose = jest.fn();
        const element = EncounterVoiceTab({
            view: buildingOf(),
            selectedKind: ProsodyMeasureKind.MedianPitch,
            voiceHistory: history,
            onCloseChange: onClose,
        });
        const detail = element as unknown as { type: unknown; props: Record<string, unknown> };

        expect(detail.type).toBe(VoiceAspectExplanation);
        expect(detail.props.aspect).toBe(history.findAspectByMeasure(ProsodyMeasureKind.MedianPitch));
        expect(detail.props.onBack).toBe(onClose);
    });

    it('stays on the overview when the selected measure has no history', () => {
        const element = EncounterVoiceTab({ view: buildingOf(), selectedKind: ProsodyMeasureKind.MedianPitch });

        expect((element as unknown as { type: unknown }).type).toBe(VoiceEarlierOverview);
    });

    it('passes the voice history link callback to the compared overview', () => {
        const onOpen = jest.fn();
        const element = EncounterVoiceTab({
            view: comparisonOf([changeOf(ProsodyMeasureKind.MedianPitch)]),
            selectedKind: null,
            voiceHistory: viewOf(ProsodyMeasureKind.MedianPitch),
            onOpenVoiceHistory: onOpen,
        }) as unknown as { type: unknown; props: Record<string, unknown> };

        expect(element.type).toBe(VoiceComparedOverview);
        expect(element.props.onOpenVoiceHistory).toBe(onOpen);
    });

    it('hides the voice history link without a callback', () => {
        const element = VoiceHistoryLink({});

        expect(element).toBeNull();
    });

    it('shows the voice history link with its callback', () => {
        const onOpen = jest.fn();
        const element = VoiceHistoryLink({ onPress: onOpen });

        expect(element).not.toBeNull();
    });

    it('passes the matching measure history to the change explanation', () => {
        const view = viewOf(ProsodyMeasureKind.MedianPitch);
        const element = EncounterVoiceTab({
            view: comparisonOf([changeOf(ProsodyMeasureKind.MedianPitch)]),
            selectedKind: ProsodyMeasureKind.MedianPitch,
            voiceHistory: view,
            onOpenVoiceHistory: jest.fn(),
        });
        const explanation = element as unknown as { type: unknown; props: Record<string, unknown> };

        expect(explanation.type).toBe(VoiceChangeExplanation);
        expect(explanation.props.historyMeasure).toBe(view.getMeasure(ProsodyMeasureKind.MedianPitch));
    });

    it('passes a null history measure when the series is missing', () => {
        const element = EncounterVoiceTab({
            view: comparisonOf([changeOf(ProsodyMeasureKind.MedianPitch)]),
            selectedKind: ProsodyMeasureKind.MedianPitch,
            voiceHistory: viewOf(ProsodyMeasureKind.LongPauses),
        });
        const explanation = element as unknown as { props: Record<string, unknown> };

        expect(explanation.props.historyMeasure).toBeNull();
    });

    it('passes the moment callback to the change explanation', () => {
        const onOpenTranscript = jest.fn();
        const element = EncounterVoiceTab({
            view: comparisonOf([changeOf(ProsodyMeasureKind.LongPauses)]),
            selectedKind: ProsodyMeasureKind.LongPauses,
            voiceHistory: viewOf(ProsodyMeasureKind.LongPauses),
            onOpenTranscript,
        }) as unknown as { props: Record<string, unknown> };

        expect(element.props.onOpenTranscript).toBe(onOpenTranscript);
    });
});
