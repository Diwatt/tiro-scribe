import { Localization } from '@/Localization';
import { EvolutionSearchResult, TranscriptSearchResult } from '@/Retrieval';
import { SubjectAskScreen } from '@/Screen/SubjectSearch/SubjectAskScreen';
import { SubjectEvolutionScreen } from '@/Screen/SubjectSearch/SubjectEvolutionScreen';
import { SubjectNoticeScreen } from '@/Screen/SubjectSearch/SubjectNoticeScreen';
import { SubjectPassagesScreen } from '@/Screen/SubjectSearch/SubjectPassagesScreen';
import { SubjectSearchScreen } from '@/Screen/SubjectSearch/SubjectSearchScreen';
import type { SubjectSearchView } from '@/ViewModel/SubjectSearch/Value/SubjectSearchView';
import { SubjectAskFormatter } from '@/ViewModel/SubjectSearch/SubjectAskFormatter';
import { SubjectDateFormatter } from '@/ViewModel/SubjectSearch/SubjectDateFormatter';
import { SubjectEvolutionFormatter } from '@/ViewModel/SubjectSearch/SubjectEvolutionFormatter';
import { SubjectNoticeFormatter } from '@/ViewModel/SubjectSearch/SubjectNoticeFormatter';
import { SubjectPassageFormatter } from '@/ViewModel/SubjectSearch/SubjectPassageFormatter';

const localization = new Localization();
const dateFormatter = new SubjectDateFormatter(localization);
const askFormatter = new SubjectAskFormatter(localization, dateFormatter);
const passageFormatter = new SubjectPassageFormatter(localization, dateFormatter);
const evolutionFormatter = new SubjectEvolutionFormatter(localization, dateFormatter, passageFormatter);
const noticeFormatter = new SubjectNoticeFormatter(localization);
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

const makeProps = (reading: SubjectSearchView) => ({
    reading,
    question: 'their sister',
    isPassagesExpanded: false,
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

const renderScreen = (props: ScreenInput) => SubjectSearchScreen(props) as unknown as RenderedElement;

describe('SubjectSearchScreen', () => {
    it('renders the ask screen with its events forwarded', () => {
        const props = makeProps(ASK_VIEW);
        const element = renderScreen(props);
        const screenProps = element.props;

        expect(element.type).toBe(SubjectAskScreen);
        expect(screenProps.view).toBe(ASK_VIEW);
        expect(screenProps.question).toBe('their sister');
        expect(screenProps.onChangeQuestion).toBe(props.onQuestionChange);
        expect(screenProps.onAsk).toBe(props.onAsk);
        expect(screenProps.onBack).toBe(props.onBack);
    });

    it('renders the passage screen with its events forwarded', () => {
        const props = makeProps(PASSAGES_VIEW);
        const element = renderScreen(props);
        const screenProps = element.props;

        expect(element.type).toBe(SubjectPassagesScreen);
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

        expect(element.type).toBe(SubjectEvolutionScreen);
        expect(screenProps.view).toBe(EVOLUTION_VIEW);
        expect(screenProps.onOpenPassage).toBe(props.onOpenPassage);
        expect(screenProps.onOpenEncounterPassages).toBe(props.onOpenEncounterPassages);
        expect(screenProps.onBack).toBe(props.onBack);
    });

    it('renders the notice screen with its retry and back events forwarded', () => {
        const props = makeProps(FAILURE_VIEW);
        const element = renderScreen(props);
        const screenProps = element.props;

        expect(element.type).toBe(SubjectNoticeScreen);
        expect(screenProps.view).toBe(FAILURE_VIEW);
        expect(screenProps.onPrimaryAction).toBe(props.onRetry);
        expect(screenProps.onBack).toBe(props.onBack);
    });
});
