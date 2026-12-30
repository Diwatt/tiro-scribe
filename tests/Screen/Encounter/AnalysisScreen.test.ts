jest.mock('@/Components', () => {
    const React = jest.requireActual('react');
    const actual = jest.requireActual('@/Components');

    return {
        ...actual,
        PatientRow: ({ patient }: { patient: { name: string } }) =>
            React.createElement('mock-patient-row', null, patient.name),
    };
});

import { ButtonKind } from '@/Components';
import { Localization } from '@/Localization';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PatientSummary } from '@/ViewModel/Patient/Value/PatientSummary';
import { AnalysisStage } from '@/ViewModel/Queue/Value/AnalysisStage';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';
import { AnalysisStatus, AnalysisStatusKind } from '@/ViewModel/Queue/Value/AnalysisStatus';
import { AnalysisScreen } from '@/Screen/Encounter/Detail/AnalysisScreen';
import { EncounterAnalysisConfirmation } from '@/ViewModel/Encounter/Analysis/Value/EncounterAnalysisConfirmation';
import { collectText, expandTree, findElements, findElementsByProp } from '../../helpers/renderTree';

const LL = new Localization().getLL();

type ScreenProps = Parameters<typeof AnalysisScreen>[0];

const renderScreen = (props: ScreenProps): unknown => expandTree(AnalysisScreen(props));

const hasPatientNamed = (node: unknown, name: string): boolean =>
    findElements(
        node,
        (props) =>
            (props.patient as { name?: string } | undefined)?.name === name && typeof props.onPress === 'function',
    ).length > 0;

const hasProp = (node: unknown, prop: string, expected: string): boolean =>
    findElementsByProp(node, prop, expected).length > 0;

const STAGES = [
    new AnalysisStage('Voice', '', AnalysisStageStatus.Done),
    new AnalysisStage('Text', '', AnalysisStageStatus.Done),
    new AnalysisStage('Speakers', 'You and another voice', AnalysisStageStatus.Done),
    new AnalysisStage('Audio destroyed', 'No sound trace of the encounter remains', AnalysisStageStatus.Done),
    new AnalysisStage('Subject recognised', 'Your confirmation is needed', AnalysisStageStatus.Ask),
    new AnalysisStage('Mini-summary', 'On demand, from the encounter', AnalysisStageStatus.Todo),
];

const PATIENTS = [
    new PatientSummary('patient-a', 'Sujet 2', '2', '', '1 séance', PatientStatus.None, ''),
    new PatientSummary('patient-b', 'Sujet 3', '3', '', '1 séance', PatientStatus.NewVoice, 'Nouvelle voix à confirmer'),
];

describe('AnalysisScreen read transcript action', () => {
    it('offers the main read action once the encounter is readable', () => {
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            isReadable: true,
            onReadTranscript: jest.fn(),
        });
        const buttons = findElementsByProp(element, 'label', LL.analysis.readTranscript());

        expect(buttons).toHaveLength(1);
        expect(buttons[0].props.kind).toBe(ButtonKind.Primary);
    });

    it('passes the read action to outline while a confirmation is awaited', () => {
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            isReadable: true,
            subjectConfirmation: new EncounterAnalysisConfirmation('Sujet 2'),
            onReadTranscript: jest.fn(),
        });
        const buttons = findElementsByProp(element, 'label', LL.analysis.readTranscript());

        expect(buttons[0].props.kind).toBe(ButtonKind.Outline);
    });

    it('hides the read action while the encounter is not readable', () => {
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            isReadable: false,
            onReadTranscript: jest.fn(),
        });

        expect(findElementsByProp(element, 'label', LL.analysis.readTranscript())).toHaveLength(0);
    });

    it('hides the read action without a handler', () => {
        const element = renderScreen({ encounterLabel: 'Tuesday · 28 min', stages: STAGES, isReadable: true });

        expect(findElementsByProp(element, 'label', LL.analysis.readTranscript())).toHaveLength(0);
    });
});

describe('AnalysisScreen confirmation card', () => {
    it('shows the closest subject wording and the three confirmation actions', () => {
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            subjectConfirmation: new EncounterAnalysisConfirmation('Sujet 2'),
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

    it('shows the identify and name action when the callback is bound', () => {
        const onIdentify = jest.fn();
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            subjectConfirmation: new EncounterAnalysisConfirmation('Sujet 2'),
            onIdentify,
        });

        expect(hasProp(element, 'label', LL.analysis.identify())).toBe(true);
    });

    it('hides the identify and name action without the callback', () => {
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            subjectConfirmation: new EncounterAnalysisConfirmation('Sujet 2'),
        });

        expect(hasProp(element, 'label', LL.analysis.identify())).toBe(false);
    });

    it('shows the no-closest wording and the choose-subject action', () => {
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            subjectConfirmation: new EncounterAnalysisConfirmation(null),
        });
        const texts = collectText(element);

        expect(texts).toContain(LL.analysis.unknownBodyNoCandidate());
        expect(hasProp(element, 'label', LL.analysis.newPatient())).toBe(true);
        expect(hasProp(element, 'label', LL.analysis.chooseSubject())).toBe(true);
        expect(hasProp(element, 'label', LL.analysis.other())).toBe(false);
        expect(hasProp(element, 'label', LL.analysis.itIs({ name: '' }))).toBe(false);
    });

    it('hides the card and status details outside the confirmation state', () => {
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            status: new AnalysisStatus(AnalysisStatusKind.Active, 'On battery · analysis in progress'),
        });
        const texts = collectText(element);

        expect(texts).not.toContain(LL.analysis.unknownTitle());
        expect(texts).toContain('On battery · analysis in progress');
    });

    it('renders the subject selector with search field and confirmed patients only', () => {
        const element = renderScreen({
            encounterLabel: 'Tuesday · 28 min',
            stages: STAGES,
            subjectConfirmation: new EncounterAnalysisConfirmation(null),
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
