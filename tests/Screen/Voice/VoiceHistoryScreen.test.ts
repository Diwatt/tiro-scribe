import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { NamedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterComparabilityIssue,
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryValue,
    VoiceHistorySeries,
} from '@/Pipeline';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { VoiceHistoryScreen } from '@/Screen/Voice/VoiceHistoryScreen';

const EXPANDABLE = new Set([
    'VoiceAspectExplanation',
    'VoiceAspectSummary',
    'VoiceAspectScreen',
    'VoiceHabitProgress',
    'VoiceHistoryHeadlineCard',
    'VoiceHistoryLegend',
    'VoiceHistoryLegendItem',
    'VoiceHistoryMeasureCard',
    'VoiceHistoryEncounter',
    'VoiceHistoryTimeline',
]);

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
const PATIENT = new NamedPatient('patient-2', 'Sujet 2');

const PITCH = new VoiceHistorySeries(
    ProsodyMeasureKind.MedianPitch,
    [104, 106, 300, 108, 110, 119].map(
        (value, index) =>
            new VoiceHistoryValue(
                `enc-${index + 1}`,
                dayjs.utc('2026-09-02T10:00:00Z').add(index * 7, 'day'),
                value,
                index === 2,
                index === 2 ? EncounterComparabilityIssue.NoisyRoom : null,
                index === 5,
            ),
    ),
    null,
);

const viewOf = (series: VoiceHistorySeries[], status: HabitStatus): ReturnType<VoiceHistoryPresenter['getView']> =>
    display.getView(
        PATIENT,
        new VoiceHistory(new Map(series.map((entry) => [entry.kind, entry])), status, 'enc-current'),
    );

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

describe('VoiceHistoryScreen', () => {
    it('shows the sentence, the timeline, the aspects and the footnote', () => {
        const view = viewOf([PITCH], new HabitStatus(4, 30, true));
        const element = expand(VoiceHistoryScreen({ view, selectedAspect: null, onBack: jest.fn() }));
        const texts = collectText(element);

        expect(hasProp(element, 'backLabel', 'Sujet 2')).toBe(true);
        expect(hasProp(element, 'label', LL.voiceHistory.sessionsSection())).toBe(true);
        expect(hasProp(element, 'label', LL.voiceHistory.aspectsSection())).toBe(true);
        for (const text of [
            LL.voiceHistory.open(),
            view.heading.subtitle,
            view.heading.context,
            view.headline.title,
            LL.voiceTab.habitMissingOne(),
            LL.voiceHistory.legendEarlier(),
            LL.voiceHistory.legendDifferent(),
            LL.voiceHistory.legendExcluded(),
            view.aspects[0].name,
            view.aspects[0].status,
            view.aspects[0].figureLabel,
            view.footnote,
        ]) {
            expect(texts).toContain(text);
        }
        expect(texts).not.toContain(LL.voiceHistory.legendUsual());
        expect(texts).not.toContain(LL.voiceHistory.legendChanged());
    });

    it('opens one aspect with its explanation and its values, the set-aside one without figure', () => {
        const view = viewOf([PITCH], new HabitStatus(4, 30, true));
        const element = expand(
            VoiceHistoryScreen({ view, selectedAspect: VoiceAspect.Pitch, onOpenEncounter: jest.fn() }),
        );
        const texts = collectText(element);
        const unit = LL.voiceTab.unitHertz();

        expect(hasProp(element, 'backLabel', LL.voiceHistory.open())).toBe(true);
        expect(texts).toContain(LL.voiceTab.definitionMedianPitch());
        expect(texts).toContain(`119 ${unit}`);
        expect(texts).toContain(LL.voiceTab.issueNoisyRoom());
        expect(texts).not.toContain(`300 ${unit}`);
    });

    it('stays on the overview when the opened aspect is missing', () => {
        const view = viewOf([PITCH], new HabitStatus(4, 30, true));
        const texts = collectText(expand(VoiceHistoryScreen({ view, selectedAspect: VoiceAspect.Pauses })));

        expect(texts).toContain(view.headline.title);
    });

    it('shows the heading alone when the patient has no session', () => {
        const view = viewOf([], new HabitStatus(0, 0, false));
        const element = expand(VoiceHistoryScreen({ view, selectedAspect: null }));

        expect(collectText(element)).toContain(LL.voiceHistory.noSessions());
        expect(hasProp(element, 'label', LL.voiceHistory.aspectsSection())).toBe(false);
    });
});
