jest.mock('@/Components', () => {
    const React = jest.requireActual('react');
    const actual = jest.requireActual('@/Components');

    return {
        ...actual,
        PatientPreview: ({
            patientId,
            name,
            onPress,
        }: {
            patientId: string;
            name: string;
            onPress?: (id: string) => void;
        }) => React.createElement('mock-patient-row', { patientId, onPress: () => onPress?.(patientId) }, name),
    };
});

import { Localization } from '@/Localization';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PatientIdentificationScreen } from '@/Screen/PatientIdentification/PatientIdentificationScreen';
import { collectText, expandTree, findElementsByProp, findElementsOfType } from '../../helpers/renderTree';

const LL = new Localization().getLL();

const PATIENTS = [
    new PatientPreviewView('patient-a', 'The wolf man', 'M', '', '2 encounters', PatientStatus.None, ''),
    new PatientPreviewView('patient-b', 'Subject 3', '3', '', '1 encounter', PatientStatus.None, ''),
];

type ScreenProps = Parameters<typeof PatientIdentificationScreen>[0];

const renderScreen = (overrides: Partial<ScreenProps> = {}): unknown =>
    expandTree(
        PatientIdentificationScreen({
            encounterTitle: 'Wednesday 4 November · 10:30',
            durationLabel: '30 min',
            summaryParagraphs: ['First paragraph.', 'Second paragraph.'],
            closestPatientName: 'The wolf man',
            pseudonym: 'Subject 2',
            isProvisional: true,
            ...overrides,
        }),
    );

const patientRows = (element: unknown): { props: Record<string, unknown> }[] => findElementsOfType(element, 'mock-patient-row');

describe('PatientIdentificationScreen', () => {
    it('recaps the session and offers the three association rows of equal weight', () => {
        const element = renderScreen();
        const texts = collectText(element);

        expect(texts).toContain('Wednesday 4 November · 10:30 · 30 min');
        expect(texts).toContain(LL.patientIdentification.closest({ name: 'The wolf man' }));
        expect(texts).toContain('First paragraph.');
        expect(texts).toContain('Second paragraph.');
        expect(texts).toContain(LL.patientIdentification.associationTitle());
        expect(texts).toContain(LL.patientIdentification.itIs({ name: 'The wolf man' }));
        expect(texts).toContain(LL.patientIdentification.chooseOther());
        expect(texts).toContain(LL.patientIdentification.noneOfThem());
    });

    it('keeps the naming zone closed until the therapist rejects every association', () => {
        const element = renderScreen();

        expect(collectText(element)).not.toContain(LL.patientIdentification.nameTitle());
        expect(findElementsByProp(element, 'label', LL.patientIdentification.useAny())).toHaveLength(0);
    });

    it('hides the closest row without a candidate', () => {
        const texts = collectText(renderScreen({ closestPatientName: null }));

        expect(texts).not.toContain(LL.patientIdentification.itIs({ name: 'The wolf man' }));
        expect(texts).not.toContain(LL.patientIdentification.noneOfThem());
        expect(texts).toContain(LL.patientIdentification.chooseAny());
        expect(texts).toContain(LL.patientIdentification.newPatient());
    });

    it('details the closest subject once its row is known', () => {
        const closestPatient = new PatientPreviewView('patient-a', 'The wolf man', 'TM', '3 Nov', '2 encounters', PatientStatus.None, '');
        const texts = collectText(renderScreen({ closestPatient }));

        expect(texts).toContain('TM');
        expect(texts).toContain('2 encounters · 3 Nov');
    });

    it('reports a session whose mini summary has not been requested yet', () => {
        const element = renderScreen({ summaryParagraphs: [] });

        expect(collectText(element)).toContain(LL.patientIdentification.summaryMissing());
    });

    it('forwards the association choice to its callback', () => {
        const onAssignToClosest = jest.fn();
        const onChooseOtherPatient = jest.fn();
        const onOpenNameZone = jest.fn();
        const element = renderScreen({ onAssignToClosest, onChooseOtherPatient, onOpenNameZone });
        const closest = findElementsByProp(element, 'label', LL.patientIdentification.itIs({ name: 'The wolf man' }))[0];
        const other = findElementsByProp(element, 'label', LL.patientIdentification.chooseOther())[0];
        const none = findElementsByProp(element, 'label', LL.patientIdentification.noneOfThem())[0];

        (closest.props.onPress as () => void)();
        (other.props.onPress as () => void)();
        (none.props.onPress as () => void)();

        expect(onAssignToClosest).toHaveBeenCalledTimes(1);
        expect(onChooseOtherPatient).toHaveBeenCalledTimes(1);
        expect(onOpenNameZone).toHaveBeenCalledTimes(1);
    });

    it('opens the naming zone with the three proposals, the regenerate action and the free field', () => {
        const element = renderScreen({
            isNameZoneOpen: true,
            proposals: ['The open door', 'The long winter', 'The quiet shore'],
        });
        const texts = collectText(element);

        expect(texts).toContain(LL.patientIdentification.nameTitle());
        expect(texts).toContain(LL.patientIdentification.nameHint({ name: 'Subject 2' }));
        expect(texts).toContain('The open door');
        expect(texts).toContain('The long winter');
        expect(texts).toContain('The quiet shore');
        expect(texts).toContain(LL.patientIdentification.regenerate());
        expect(findElementsByProp(element, 'placeholder', LL.patientIdentification.freeNamePlaceholder())).toHaveLength(1);
    });

    it('selects exactly one proposal in the naming zone and forwards the tap', () => {
        const onSelectProposal = jest.fn();
        const element = renderScreen({
            isNameZoneOpen: true,
            proposals: ['The open door', 'The long winter', 'The quiet shore'],
            selectedProposal: 'The long winter',
            onSelectProposal,
        });
        const radios = findElementsByProp(element, 'accessibilityRole', 'radio');
        const checked = radios.filter(
            (radio) => (radio.props.accessibilityState as { checked: boolean } | undefined)?.checked === true,
        );

        expect(radios).toHaveLength(3);
        expect(checked).toHaveLength(1);

        (radios[0].props.onPress as () => void)();

        expect(onSelectProposal).toHaveBeenCalledWith('The open door');
    });

    it('keeps the use action disabled until a name is chosen', () => {
        const element = renderScreen({ isNameZoneOpen: true, proposals: ['The open door'] });
        const useButton = findElementsByProp(element, 'label', LL.patientIdentification.useAny())[0];

        expect(useButton.props.isDisabled).toBe(true);
    });

    it('enables the use action once a name is chosen and keeps the pseudonym as the outline action', () => {
        const onUseName = jest.fn();
        const onKeepPseudonym = jest.fn();
        const element = renderScreen({
            isNameZoneOpen: true,
            proposals: ['The open door'],
            selectedProposal: 'The open door',
            chosenName: 'The open door',
            onUseName,
            onKeepPseudonym,
        });
        const useButton = findElementsByProp(element, 'label', LL.patientIdentification.useName({ name: 'The open door' }))[0];
        const keepButton = findElementsByProp(element, 'label', LL.patientIdentification.keep({ name: 'Subject 2' }))[0];

        expect(useButton.props.isDisabled).toBe(false);
        expect(keepButton.props.kind).toBe('outline');
        (useButton.props.onPress as () => void)();
        (keepButton.props.onPress as () => void)();

        expect(onUseName).toHaveBeenCalledTimes(1);
        expect(onKeepPseudonym).toHaveBeenCalledTimes(1);
    });

    it('forwards the free name and the regenerate request', () => {
        const onFreeNameChange = jest.fn();
        const onRegenerateNames = jest.fn();
        const element = renderScreen({
            isNameZoneOpen: true,
            proposals: ['The open door'],
            onFreeNameChange,
            onRegenerateNames,
        });
        const input = findElementsByProp(element, 'placeholder', LL.patientIdentification.freeNamePlaceholder())[0];
        const regenerate = findElementsByProp(element, 'accessibilityRole', 'button').find((button) =>
            collectText(button).includes(LL.patientIdentification.regenerate()),
        ) as { props: Record<string, unknown> };

        (input.props.onChangeText as (value: string) => void)('The quiet shore');
        (regenerate.props.onPress as () => void)();

        expect(onFreeNameChange).toHaveBeenCalledWith('The quiet shore');
        expect(onRegenerateNames).toHaveBeenCalledTimes(1);
    });

    it('says the names are coming and offers no refresh while the names are being prepared', () => {
        const element = renderScreen({ isNameZoneOpen: true, isGenerating: true });
        const texts = collectText(element);

        expect(texts).toContain(LL.patientIdentification.namesLoading());
        expect(texts).not.toContain(LL.patientIdentification.regenerate());
        expect(findElementsByProp(element, 'accessibilityRole', 'radio')).toHaveLength(0);
    });

    it('falls back to the free field when no name could be proposed and still offers a regeneration', () => {
        const element = renderScreen({ isNameZoneOpen: true, proposals: [] });

        expect(collectText(element)).toContain(LL.patientIdentification.freeNameAlone());
        expect(collectText(element)).toContain(LL.patientIdentification.regenerate());
    });

    it('opens the confirmed-subject selector with its search field', () => {
        const element = renderScreen({
            isSelectorOpen: true,
            query: '',
            patients: PATIENTS,
        });
        const texts = collectText(element);

        expect(texts).toContain(LL.patientIdentification.selectorTitle());
        expect(findElementsByProp(element, 'placeholder', LL.patientIdentification.searchPlaceholder()).length).toBeGreaterThanOrEqual(
            1,
        );
        expect(texts).toContain('The wolf man');
        expect(texts).toContain('Subject 3');
        expect(patientRows(element)).toHaveLength(2);
    });

    it('forwards the selected subject and the query to their callbacks', () => {
        const onSelectPatient = jest.fn();
        const onPatientQueryChange = jest.fn();
        const element = renderScreen({
            isSelectorOpen: true,
            patients: PATIENTS,
            onSelectPatient,
            onPatientQueryChange,
        });
        const rows = patientRows(element);
        const search = findElementsByProp(element, 'placeholder', LL.patientIdentification.searchPlaceholder())[0];

        (rows[0].props.onPress as () => void)();
        (search.props.onChangeText as (value: string) => void)('wolf');

        expect(onSelectPatient).toHaveBeenCalledWith('patient-a');
        expect(onPatientQueryChange).toHaveBeenCalledWith('wolf');
    });

    it('closes the selector from its overlay and its close button', () => {
        const onClosePatientSelector = jest.fn();
        const element = renderScreen({ isSelectorOpen: true, patients: PATIENTS, onClosePatientSelector });
        const closeButtons = findElementsByProp(element, 'accessibilityLabel', LL.shell.close());

        expect(closeButtons.length).toBeGreaterThanOrEqual(1);
        (closeButtons[0].props.onPress as () => void)();

        expect(onClosePatientSelector).toHaveBeenCalled();
    });

    it('shows the selector empty state without confirmed subjects', () => {
        const element = renderScreen({ isSelectorOpen: true, patients: [] });

        expect(collectText(element)).toContain(LL.patientList.empty());
    });

    it('opens the naming zone directly for a confirmed unnamed first subject', () => {
        const element = renderScreen({ isProvisional: false, proposals: ['The open door'] });
        const texts = collectText(element);

        expect(texts).not.toContain(LL.patientIdentification.associationTitle());
        expect(texts).toContain(LL.patientIdentification.nameTitle());
        expect(texts).toContain('The open door');
    });

    it('shows the association failure as a notice', () => {
        const element = renderScreen({ error: LL.patientIdentification.associateFailed() });

        expect(collectText(element)).toContain(LL.patientIdentification.associateFailed());
    });
});
