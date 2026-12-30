import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterThemePresence,
    EvolutionSearchResult,
    TranscriptSearchHit,
} from '@/Retrieval';
import { SubjectEvolutionScreen } from '@/Screen/SubjectSearch/SubjectEvolutionScreen';
import { SubjectDateFormatter } from '@/ViewModel/SubjectSearch/SubjectDateFormatter';
import { SubjectEvolutionFormatter } from '@/ViewModel/SubjectSearch/SubjectEvolutionFormatter';
import { SubjectPassageFormatter } from '@/ViewModel/SubjectSearch/SubjectPassageFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const dateFormatter = new SubjectDateFormatter(localization);
const passageFormatter = new SubjectPassageFormatter(localization, dateFormatter);
const display = new SubjectEvolutionFormatter(localization, dateFormatter, passageFormatter);

const ENCOUNTERS = [
    ['enc-1', '2026-06-24T10:00:00Z'],
    ['enc-2', '2026-07-08T10:00:00Z'],
    ['enc-3', '2026-07-22T10:00:00Z'],
    ['enc-4', '2026-08-26T10:00:00Z'],
    ['enc-5', '2026-11-04T10:00:00Z'],
] as const;
const ENCOUNTER_MAP = new Map(
    ENCOUNTERS.map(([uuid, iso]) => [
        uuid,
        new Encounter({ therapistId: 'therapist-1', uuid, createdAt: dayjs.utc(iso) }),
    ]),
);

const hitOf = (encounterId: string): TranscriptSearchHit =>
    new TranscriptSearchHit(
        `chunk-${encounterId}`,
        encounterId,
        'patient-1',
        134_000,
        139_000,
        `Passage of ${encounterId}`,
        'patient',
        true,
        0.8,
        0.03,
    );

const RESULT = new EvolutionSearchResult(
    [
        new EncounterThemePresence('enc-1', true, 0.1, false, null, 0),
        new EncounterThemePresence('enc-2', true, 0.8, true, hitOf('enc-2'), 2),
        new EncounterThemePresence('enc-3', true, 0.2, false, null, 0),
        new EncounterThemePresence('enc-4', true, 0.1, false, null, 0),
        new EncounterThemePresence('enc-5', true, 0.7, true, hitOf('enc-5'), 1),
    ],
    5,
    5,
);
const VIEW = display.getEvolutionView('their sister', RESULT, ENCOUNTER_MAP);

const dateLabelOf = (iso: string): string =>
    dayjs.utc(iso).local().format(LL.patientList.dateFormat());

const EXPANDABLE = new Set([
    'SubjectEvolutionRow',
    'SubjectPassageCard',
    'SubjectPreparationNotice',
    'PillButton',
    'Tag',
]);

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

const renderEvolution = () =>
    SubjectEvolutionScreen({
        view: VIEW,
        onOpenPassage: jest.fn(),
        onOpenEncounterPassages: jest.fn(),
        onBack: jest.fn(),
    });

describe('SubjectEvolutionScreen', () => {
    it('shows the topic title, the first and last mention and the chronological section', () => {
        const element = expand(renderEvolution());
        const texts = collectText(element);

        expect(texts).toContain(VIEW.title);
        expect(texts).toContain(VIEW.firstLastLabel as string);
        expect(hasProp(element, 'label', VIEW.sectionLabel)).toBe(true);
        expect(texts).toContain(VIEW.privacyNote);
    });

    it('shows present encounters with their closest passage and explicit absent rows', () => {
        const element = expand(renderEvolution());
        const texts = collectText(element);

        expect(texts).toContain('Passage of enc-2');
        expect(texts).toContain('Passage of enc-5');
        expect(texts).toContain(`${dateLabelOf('2026-06-24T10:00:00Z')} · ${LL.subjectSearch.absentTheme()}`);
        expect(texts).toContain(
            `${LL.subjectSearch.absentRange({
                first: dateLabelOf('2026-07-22T10:00:00Z'),
                last: dateLabelOf('2026-08-26T10:00:00Z'),
            })} · ${LL.subjectSearch.absentCount({ count: 2 })}`,
        );
    });

    it('offers the passage count action only for an encounter with several passages', () => {
        const texts = collectText(expand(renderEvolution()));

        expect(texts).toContain(LL.subjectSearch.seePassages({ count: 2 }));
        expect(texts).not.toContain(LL.subjectSearch.seePassages({ count: 1 }));
    });
});
