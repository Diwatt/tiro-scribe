import { Localization } from '@/Localization';
import { PatientThemeList } from '@/Screen/PatientSearch/PatientThemeList';
import { SynthesisSection } from '@/Screen/PatientSearch/SynthesisSection';
import { AnswerSentence } from '@/ViewModel/PatientSearch/Synthesis/Value/AnswerSentence';
import { AnswerView } from '@/ViewModel/PatientSearch/Synthesis/Value/AnswerView';
import { LaunchView } from '@/ViewModel/PatientSearch/Synthesis/Value/LaunchView';
import { ObstacleKind } from '@/ViewModel/PatientSearch/Synthesis/Value/ObstacleKind';
import { ProgressView } from '@/ViewModel/PatientSearch/Synthesis/Value/ProgressView';
import { SourceView } from '@/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import type { SynthesisView } from '@/ViewModel/PatientSearch/Synthesis/Value/SynthesisView';
import { UnavailableView } from '@/ViewModel/PatientSearch/Synthesis/Value/UnavailableView';
import { ThemeSectionView } from '@/ViewModel/PatientSearch/Value/ThemeSectionView';
import { ThemeView } from '@/ViewModel/PatientSearch/Value/ThemeView';
import { collectText, expandTree, findElementsByProp } from '../../helpers/renderTree';

const LL = new Localization().getLL();

const render = (view: SynthesisView) => {
    const handlers = {
        onLaunch: jest.fn(),
        onUseSummaries: jest.fn(),
        onCancel: jest.fn(),
        onOpenSource: jest.fn(),
        onOpenModels: jest.fn(),
    };

    return { element: expandTree(SynthesisSection({ view, ...handlers })), ...handlers };
};

const pressLabel = (element: unknown, label: string): void =>
    (findElementsByProp(element, 'label', label)[0]?.props.onPress as () => void)();

const pressText = (element: unknown, text: string): void => {
    const button = findElementsByProp(element, 'accessibilityRole', 'button').find((candidate) =>
        collectText(candidate).includes(text),
    );
    (button?.props.onPress as () => void)();
};

describe('SynthesisSection', () => {
    it('carries no sample tag: the answer is written on the phone', () => {
        expect(collectText(render(new LaunchView('Title', 'Basis', false)).element)).not.toContain(
            LL.sampleContent.tag(),
        );
    });

    it('launches on demand and offers the summaries after a search', () => {
        const { element, onLaunch, onUseSummaries } = render(new LaunchView('Title', 'Basis', true));
        pressLabel(element, LL.synthesis.launch());
        pressText(element, LL.synthesis.useSummaries());

        expect(collectText(element)).toEqual(expect.arrayContaining(['Title', 'Basis']));
        expect(onLaunch).toHaveBeenCalledTimes(1);
        expect(onUseSummaries).toHaveBeenCalledTimes(1);
    });

    it('has no other basis to offer from the summaries', () => {
        const texts = collectText(render(new LaunchView('Title', 'Basis', false)).element);

        expect(texts).not.toContain(LL.synthesis.useSummaries());
    });

    it('cancels while it writes', () => {
        const { element, onCancel } = render(new ProgressView('Writing', 'Keep reading'));
        pressLabel(element, LL.synthesis.cancel());

        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('opens the sources of the answer and shows its caution', () => {
        const passage = new SourceView(1, '4 Nov', '02:14', 'enc-1', 134_000);
        const summary = new SourceView(2, '3 Oct', 'summary', 'enc-2', null);
        const { element, onOpenSource } = render(
            new AnswerView([new AnswerSentence('A sentence', 1)], [passage, summary]),
        );
        pressText(element, '02:14');

        expect(onOpenSource).toHaveBeenCalledWith(passage);
        expect(collectText(element)).toEqual(expect.arrayContaining(['A sentence', LL.synthesis.disclaimer()]));
    });

    it('opens the models when the summary model is missing, and retries otherwise', () => {
        const missing = render(new UnavailableView(ObstacleKind.ModelMissing, 'Missing', 'Open'));
        const failed = render(new UnavailableView(ObstacleKind.Failed, 'Failed', 'Retry'));
        pressLabel(missing.element, 'Open');
        pressLabel(failed.element, 'Retry');

        expect(missing.onOpenModels).toHaveBeenCalledTimes(1);
        expect(failed.onLaunch).toHaveBeenCalledTimes(1);
    });

    it('states an obstacle without action', () => {
        const { element } = render(new UnavailableView(ObstacleKind.Busy, 'Busy'));

        expect(collectText(element)).toContain('Busy');
        expect(findElementsByProp(element, 'accessibilityRole', 'button')).toHaveLength(0);
    });
});

describe('PatientThemeList', () => {
    it('lists the themes and searches the one picked', () => {
        const onPick = jest.fn();
        const view = new ThemeSectionView('June', [
            new ThemeView('Sleep', '1 of 2', 'Sleep, 1 of 2', [1, 0]),
            new ThemeView('Work', '2 of 2', 'Work, 2 of 2', [0.5, 1]),
        ]);
        const element = expandTree(PatientThemeList({ view, onPick }));
        (findElementsByProp(element, 'accessibilityLabel', 'Work, 2 of 2')[0]?.props.onPress as () => void)();

        expect(collectText(element)).toEqual(expect.arrayContaining(['Sleep', '1 of 2', LL.sampleContent.tag()]));
        expect(onPick).toHaveBeenCalledWith('Work');
    });
});
