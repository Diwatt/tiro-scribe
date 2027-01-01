import type { Meta, StoryObj } from '@storybook/react-native';
import type React from 'react';
import { ScreenFrame } from '../../src/Components';
import { Localization } from '../../src/Localization';
import { SynthesisSection } from '../../src/Screen/PatientSearch/SynthesisSection';
import { AnswerSentence } from '../../src/ViewModel/PatientSearch/Synthesis/Value/AnswerSentence';
import { AnswerView } from '../../src/ViewModel/PatientSearch/Synthesis/Value/AnswerView';
import { LaunchView } from '../../src/ViewModel/PatientSearch/Synthesis/Value/LaunchView';
import { ObstacleKind } from '../../src/ViewModel/PatientSearch/Synthesis/Value/ObstacleKind';
import { ProgressView } from '../../src/ViewModel/PatientSearch/Synthesis/Value/ProgressView';
import { SourceView } from '../../src/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import type { SynthesisView } from '../../src/ViewModel/PatientSearch/Synthesis/Value/SynthesisView';
import { UnavailableView } from '../../src/ViewModel/PatientSearch/Synthesis/Value/UnavailableView';

const synthesis = new Localization().getLL().synthesis;

const storyOf = (view: SynthesisView): StoryObj => ({
    render: (): React.JSX.Element => (
        <ScreenFrame>
            <SynthesisSection view={view} />
        </ScreenFrame>
    ),
});

const meta: Meta = { title: 'Screen/Synthesis' };

export default meta;

export const Launch = storyOf(new LaunchView(synthesis.recentTitle(), synthesis.basisSummaryMany({ count: 5 }), false));

export const Progress = storyOf(new ProgressView(synthesis.writing(), synthesis.keepReading()));

export const Answer = storyOf(
    new AnswerView(
        [new AnswerSentence('Le patient a parlé de son sommeil.', 1)],
        [new SourceView(1, '4 nov.', '02:14', 'enc-1', 134_000)],
    ),
);

export const Unavailable = storyOf(new UnavailableView(ObstacleKind.Busy, synthesis.busy()));
