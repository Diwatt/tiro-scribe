import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { NamedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import {
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryBand,
    VoiceHistoryPoint,
    VoiceHistorySeries,
} from '@/Pipeline';
import { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ComparedVoiceView';
import { VoiceChangeView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceChangeView';
import { VoiceFigureView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceFigureView';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceGapView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapView';
import { VoiceHeadline } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { EncounterVoiceTab } from '@/Screen/Encounter/Sheet/EncounterVoiceTab';
import { VoiceChangeExplanation } from '@/Screen/Encounter/Voice/VoiceChangeExplanation';
import { VoiceComparedOverview } from '@/Screen/Encounter/Voice/VoiceComparedOverview';
import { VoiceHistoryLink } from '@/Screen/Encounter/Voice/VoiceHistoryLink';
import { VoiceLearningCard } from '@/Screen/Encounter/Voice/VoiceLearningCard';
import { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';

dayjs.extend(utc);

const localization = new Localization();
const patientFormatter = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const display = new VoiceHistoryPresenter(localization, patientFormatter);
const SUBJECT = new NamedPatient('patient-2', 'Sujet 2');

const changeOf = (kind: ProsodyMeasureKind): VoiceChangeView =>
    new VoiceChangeView(
        kind,
        'Voix plus aiguë',
        'cette séance',
        new VoiceFigureView('160', '186', 'Hz'),
        new VoiceGapView(VoiceGapLevel.Slight, 'léger'),
        'La hauteur habituelle de sa voix.',
        'Aujourd’hui 186 Hz, d’habitude autour de 160 Hz.',
        [],
        'Hors de son habitude à cette séance.',
        '0 des 0 dernières séances hors de son habitude',
        [],
    );

const comparisonOf = (changes: readonly VoiceChangeView[]): ComparedVoiceView =>
    new ComparedVoiceView(changes, [], new VoiceHeadline('Sa voix est stable.', null, true), 5, 30, 0, []);

const buildingOf = (): BuildingVoiceView =>
    new BuildingVoiceView(3, 5, '3 séances sur 5', '3 séances sur 5. Encore 2 avant de pouvoir dire ce qui change.', []);

const viewOf = (kind: ProsodyMeasureKind) =>
    display.getView(
        SUBJECT,
        new VoiceHistory(
            new Map([
                [
                    kind,
                    new VoiceHistorySeries(
                        kind,
                        [
                            new VoiceHistoryPoint(
                                'enc-1',
                                dayjs.utc('2026-09-02T10:00:00Z'),
                                154,
                                false,
                                null,
                                true,
                            ),
                        ],
                        new VoiceHistoryBand(150, 170),
                    ),
                ],
            ]),
            new HabitStatus(5, 30, true),
            'enc-1',
        ),
    );

const findByType = (node: unknown, type: unknown): { props: Record<string, unknown> } | null => {
    if (node === null || typeof node !== 'object') {
        return null;
    }
    if (Array.isArray(node)) {
        for (const child of node) {
            const found = findByType(child, type);
            if (found !== null) {
                return found;
            }
        }

        return null;
    }
    const element = node as { type?: unknown; props?: Record<string, unknown> & { children?: unknown } };
    if (element.type === type) {
        return element as unknown as { props: Record<string, unknown> };
    }

    return findByType(element.props?.children, type);
};

describe('EncounterVoiceTab voice history', () => {
    it('shows the learning card while the habit is learned', () => {
        const element = EncounterVoiceTab({ view: buildingOf(), selectedKind: null });

        expect(findByType(element, VoiceLearningCard)).not.toBeNull();
    });

    it('passes the voice history link callback to the learning card', () => {
        const onOpen = jest.fn();
        const element = EncounterVoiceTab({
            view: buildingOf(),
            selectedKind: null,
            onOpenVoiceHistory: onOpen,
        });

        expect(findByType(element, VoiceLearningCard)?.props.onOpenHistory).toBe(onOpen);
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
});
