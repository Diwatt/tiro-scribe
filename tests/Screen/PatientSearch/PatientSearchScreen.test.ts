import { Localization } from '@/Localization';
import { EvolutionSearchResult, TranscriptSearchResult } from '@/Retrieval';
import { PatientAskScreen } from '@/Screen/PatientSearch/PatientAskScreen';
import { PatientEvolutionScreen } from '@/Screen/PatientSearch/PatientEvolutionScreen';
import { PatientNoticeScreen } from '@/Screen/PatientSearch/PatientNoticeScreen';
import { PatientPassagesScreen } from '@/Screen/PatientSearch/PatientPassagesScreen';
import { PatientSearchScreen } from '@/Screen/PatientSearch/PatientSearchScreen';
import type { PatientSearchView } from '@/ViewModel/PatientSearch/Value/PatientSearchView';
import { AskFormatter } from '@/ViewModel/PatientSearch/AskFormatter';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import { EvolutionFormatter } from '@/ViewModel/PatientSearch/EvolutionFormatter';
import { NoticeFormatter } from '@/ViewModel/PatientSearch/NoticeFormatter';
import { PassageFormatter } from '@/ViewModel/PatientSearch/PassageFormatter';

const localization = new Localization();
const dateFormatter = new DateFormatter(localization);
const askFormatter = new AskFormatter(localization, dateFormatter);
const passageFormatter = new PassageFormatter(localization, dateFormatter);
const evolutionFormatter = new EvolutionFormatter(localization, dateFormatter, passageFormatter);
const noticeFormatter = new NoticeFormatter(localization);
const ASK_VIEW = askFormatter.getAskView([]);
const PASSAGES_VIEW = passageFormatter.getPassagesView(
    'their sister',
    new TranscriptSearchResult([], 0, 0),
    new Map(),
);
const EVOLUTION_VIEW = evolutionFormatter.getEvolutionView(
    'their sister',
    new EvolutionSearchResult([], 0, 0),
    new Map(),
);
const FAILURE_VIEW = noticeFormatter.getFailureView();

const makeProps = (view: PatientSearchView) => ({
    view,
    question: 'their sister',
    isPassagesExpanded: false,
    isSearching: false,
    preparation: null,
    onQuestionChange: jest.fn(),
    onAsk: jest.fn(),
    onPickExample: jest.fn(),
    onBack: jest.fn(),
    onToggleExpanded: jest.fn(),
    onOpenPassage: jest.fn(),
    onOpenEvolution: jest.fn(),
    onOpenEncounterPassages: jest.fn(),
    onRetry: jest.fn(),
});

type RenderedElement = { type: unknown; props: Record<string, unknown> };
type ScreenInput = ReturnType<typeof makeProps>;

const renderScreen = (props: ScreenInput) => PatientSearchScreen(props) as unknown as RenderedElement;

describe('PatientSearchScreen', () => {
    it('renders the ask screen with its events forwarded', () => {
        const props = { ...makeProps(ASK_VIEW), isSearching: true };
        const element = renderScreen(props);
        const screenProps = element.props;

        expect(element.type).toBe(PatientAskScreen);
        expect(screenProps.view).toBe(ASK_VIEW);
        expect(screenProps.question).toBe('their sister');
        expect(screenProps.isSearching).toBe(true);
        expect(screenProps.onChangeQuestion).toBe(props.onQuestionChange);
        expect(screenProps.onAsk).toBe(props.onAsk);
        expect(screenProps.onBack).toBe(props.onBack);
    });

    it('renders the passage screen with its events forwarded', () => {
        const props = makeProps(PASSAGES_VIEW);
        const element = renderScreen(props);
        const screenProps = element.props;

        expect(element.type).toBe(PatientPassagesScreen);
        expect(screenProps.view).toBe(PASSAGES_VIEW);
        expect(screenProps.onToggleExpanded).toBe(props.onToggleExpanded);
        expect(screenProps.onOpenPassage).toBe(props.onOpenPassage);
        expect(screenProps.onOpenEvolution).toBe(props.onOpenEvolution);
        expect(screenProps.onBack).toBe(props.onBack);
    });

    it('renders the evolution screen with its events forwarded', () => {
        const props = makeProps(EVOLUTION_VIEW);
        const element = renderScreen(props);
        const screenProps = element.props;

        expect(element.type).toBe(PatientEvolutionScreen);
        expect(screenProps.view).toBe(EVOLUTION_VIEW);
        expect(screenProps.onOpenPassage).toBe(props.onOpenPassage);
        expect(screenProps.onOpenEncounterPassages).toBe(props.onOpenEncounterPassages);
        expect(screenProps.onBack).toBe(props.onBack);
    });

    it('renders the notice screen with its retry and back events forwarded', () => {
        const props = makeProps(FAILURE_VIEW);
        const element = renderScreen(props);
        const screenProps = element.props;

        expect(element.type).toBe(PatientNoticeScreen);
        expect(screenProps.view).toBe(FAILURE_VIEW);
        expect(screenProps.onPrimaryAction).toBe(props.onRetry);
        expect(screenProps.onBack).toBe(props.onBack);
    });
});
