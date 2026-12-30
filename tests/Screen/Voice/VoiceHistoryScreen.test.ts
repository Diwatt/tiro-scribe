import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { NamedSubject } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterComparabilityIssue,
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryBand,
    VoiceHistoryPoint,
    VoiceHistorySeries,
} from '@/Pipeline';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { VoiceHistoryScreen } from '@/Screen/Voice/VoiceHistoryScreen';

const EXPANDABLE = new Set([
    'VoiceHistoryMeasureSelector',
    'VoiceHistoryMeasureCard',
    'VoiceHistoryLegend',
    'VoiceHistoryLegendItem',
    'VoiceHistoryExcludedRow',
]);

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const patientFormatter = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const display = new VoiceHistoryPresenter(localization, patientFormatter);
const SUBJECT = new NamedSubject('patient-2', 'Sujet 2');

const pointOf = (
    encounterId: string,
    iso: string,
    value: number | null,
    options: { isExcluded?: boolean; exclusionReason?: EncounterComparabilityIssue | null; isCurrentEncounter?: boolean } = {},
): VoiceHistoryPoint =>
    new VoiceHistoryPoint(
        encounterId,
        dayjs.utc(iso),
        value,
        options.isExcluded ?? false,
        options.exclusionReason ?? null,
        options.isCurrentEncounter ?? false,
    );

const viewOf = (series: VoiceHistorySeries[], status: HabitStatus): ReturnType<VoiceHistoryPresenter['getView']> =>
    display.getView(
        SUBJECT,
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
    it('shows the heading, headline card, measure, legend and excluded encounter', () => {
        const view = viewOf(
            [
                new VoiceHistorySeries(
                    ProsodyMeasureKind.MedianPitch,
                    [
                        pointOf('enc-1', '2026-09-02T10:00:00Z', 154),
                        pointOf('enc-2', '2026-09-09T10:00:00Z', 186, { isCurrentEncounter: true }),
                        pointOf('enc-3', '2026-09-16T10:00:00Z', 170, {
                            isExcluded: true,
                            exclusionReason: EncounterComparabilityIssue.NoisyRoom,
                            isCurrentEncounter: true,
                        }),
                    ],
                    new VoiceHistoryBand(150, 170),
                ),
            ],
            new HabitStatus(5, 30, true),
        );
        const texts = collectText(
            expand(
                VoiceHistoryScreen({
                    view,
                    selectedKind: ProsodyMeasureKind.MedianPitch,
                    onSelectKind: jest.fn(),
                    onOpenEncounter: jest.fn(),
                    onBack: jest.fn(),
                }),
            ),
        );

        expect(texts).toContain(LL.voiceHistory.open());
        expect(texts).toContain(view.subtitle);
        expect(texts).toContain(view.headlineContext);
        expect(texts).toContain(view.headline);
        expect(texts).toContain(view.headlineDetail);
        expect(texts).toContain(view.bandNote);
        expect(texts).toContain(LL.voiceTab.nameMedianPitch());
        expect(texts).toContain(LL.voiceHistory.legendUsual());
        expect(texts).toContain(LL.voiceHistory.legendChanged());
        expect(texts).toContain(LL.voiceHistory.legendExcluded());
        expect(texts).toContain(LL.voiceHistory.legendCurrent());
        expect(texts).toContain(LL.voiceTab.issueNoisyRoom());
        const element = expand(
            VoiceHistoryScreen({
                view,
                selectedKind: ProsodyMeasureKind.MedianPitch,
                onSelectKind: jest.fn(),
                onOpenEncounter: jest.fn(),
                onBack: jest.fn(),
            }),
        );
        expect(hasProp(element, 'label', LL.voiceHistory.excludedSection())).toBe(true);
        expect(hasProp(element, 'backLabel', 'Sujet 2')).toBe(true);
    });

    it('shows the missing habit label while the habit is not armed', () => {
        const view = viewOf(
            [
                new VoiceHistorySeries(
                    ProsodyMeasureKind.MedianPitch,
                    [pointOf('enc-1', '2026-09-02T10:00:00Z', 160, { isCurrentEncounter: true })],
                    null,
                ),
            ],
            new HabitStatus(2, 30, true),
        );
        const texts = collectText(
            expand(VoiceHistoryScreen({ view, selectedKind: ProsodyMeasureKind.MedianPitch })),
        );

        expect(texts).toContain(LL.voiceHistory.missingHabitMany({ count: 3 }));
        expect(
            hasProp(
                expand(VoiceHistoryScreen({ view, selectedKind: ProsodyMeasureKind.MedianPitch })),
                'label',
                LL.voiceHistory.excludedSection(),
            ),
        ).toBe(false);
    });

    it('shows the empty state when the patient has no session', () => {
        const view = viewOf([], new HabitStatus(0, 0, false));
        const texts = collectText(
            expand(VoiceHistoryScreen({ view, selectedKind: ProsodyMeasureKind.MedianPitch })),
        );

        expect(texts.filter((text) => text === LL.voiceHistory.noSessions()).length).toBeGreaterThan(0);
        expect(texts).toContain(LL.voiceHistory.missingHabitMany({ count: 5 }));
    });

    it('selects the first measure when the requested one is absent from the view', () => {
        const view = viewOf(
            [
                new VoiceHistorySeries(
                    ProsodyMeasureKind.LongPauses,
                    [pointOf('enc-1', '2026-09-02T10:00:00Z', 2, { isCurrentEncounter: true })],
                    null,
                ),
            ],
            new HabitStatus(1, 30, true),
        );
        const texts = collectText(
            expand(VoiceHistoryScreen({ view, selectedKind: ProsodyMeasureKind.MedianPitch })),
        );

        expect(texts).toContain(LL.voiceTab.nameLongPauses());
        expect(texts).not.toContain(LL.voiceTab.nameMedianPitch());
    });
});
