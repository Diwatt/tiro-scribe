jest.mock('@/Components', () => {
    const React = jest.requireActual('react');

    return {
        PatientRow: ({ patient }: { patient: { name: string } }) =>
            React.createElement('mock-patient-row', null, patient.name),
    };
});

import { Localization } from '@/Localization';
import { AnalysisStage, AnalysisStatus, AnalysisStatusKind, PatientStatus, PatientSummary, StageState } from '@/ViewData';
import { AnalysisScreen } from '@/Screen/Encounter/Detail/AnalysisScreen';
import { EncounterAnalysisConfirmation } from '@/State/Encounter/EncounterAnalysisConfirmation';

const LL = new Localization().getLL();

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

const hasPatientNamed = (node: unknown, name: string): boolean => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return false;
    }
    if (Array.isArray(node)) {
        return node.some((child) => hasPatientNamed(child, name));
    }
    const element = node as { props?: Record<string, unknown> };
    const patient = element.props?.patient as { name?: string } | undefined;
    if (patient?.name === name && typeof element.props?.onPress === 'function') {
        return true;
    }

    return hasPatientNamed(element.props?.children, name);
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

const STAGES = [
    new AnalysisStage('Voice', '', StageState.Done),
    new AnalysisStage('Text', '', StageState.Done),
    new AnalysisStage('Speakers', 'You and another voice', StageState.Done),
    new AnalysisStage('Audio destroyed', 'No sound trace of the encounter remains', StageState.Done),
    new AnalysisStage('Subject recognised', 'Your confirmation is needed', StageState.Ask),
    new AnalysisStage('Mini-summary', 'On demand, from the encounter', StageState.Todo),
];

const PATIENTS = [
    new PatientSummary('patient-a', 'Sujet 2', '', '1 séance', PatientStatus.None, ''),
    new PatientSummary('patient-b', 'Sujet 3', '', '1 séance', PatientStatus.NewVoice, 'Nouvelle voix à confirmer'),
];

describe('AnalysisScreen confirmation card', () => {
    it('shows the closest subject wording and the three confirmation actions', () => {
        const element = AnalysisScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            subjectConfirmation: new EncounterAnalysisConfirmation('provisional-1', 'patient-a', 'Sujet 2'),
        });
        const texts = collectText(element);

        expect(texts).toContain('?');
        expect(texts).toContain(LL.analysis.unknownTitle());
        expect(texts).toContain(LL.analysis.unknownBody({ name: 'Sujet 2' }));
        expect(hasProp(element, 'label', LL.analysis.newPatient())).toBe(true);
        expect(hasProp(element, 'label', LL.analysis.itIs({ name: 'Sujet 2' }))).toBe(true);
        expect(hasProp(element, 'label', LL.analysis.other())).toBe(true);
        expect(texts).toContain(LL.analysis.footnote());
    });

    it('shows the no-closest wording and the choose-subject action', () => {
        const element = AnalysisScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            subjectConfirmation: new EncounterAnalysisConfirmation('provisional-1', null, null),
        });
        const texts = collectText(element);

        expect(texts).toContain(LL.analysis.unknownBodyNoCandidate());
        expect(hasProp(element, 'label', LL.analysis.newPatient())).toBe(true);
        expect(hasProp(element, 'label', LL.analysis.chooseSubject())).toBe(true);
        expect(hasProp(element, 'label', LL.analysis.other())).toBe(false);
        expect(hasProp(element, 'label', LL.analysis.itIs({ name: '' }))).toBe(false);
    });

    it('hides the card and status details outside the confirmation state', () => {
        const element = AnalysisScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            status: new AnalysisStatus(AnalysisStatusKind.Active, 'On battery · analysis in progress'),
        });
        const texts = collectText(element);

        expect(texts).not.toContain(LL.analysis.unknownTitle());
        expect(texts).toContain('On battery · analysis in progress');
    });

    it('renders the subject selector with search field and confirmed patients only', () => {
        const element = AnalysisScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            subjectConfirmation: new EncounterAnalysisConfirmation('provisional-1', null, null),
            isSelectorOpen: true,
            query: '',
            patients: PATIENTS,
            onSelectSubject: jest.fn(),
        });
        const texts = collectText(element);

        expect(texts).toContain(LL.patientList.title());
        expect(hasProp(element, 'placeholder', LL.patientList.search())).toBe(true);
        expect(hasPatientNamed(element, 'Sujet 2')).toBe(true);
        expect(hasPatientNamed(element, 'Sujet 3')).toBe(true);
    });
});
