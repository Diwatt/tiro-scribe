import type { Meta, StoryObj } from '@storybook/react-native';
import type React from 'react';
import { Localization } from '../../src/Localization';
import { ComparisonScreen } from '../../src/Screen/Encounter/Note/ComparisonScreen';
import { DraftScreen } from '../../src/Screen/Encounter/Note/DraftScreen';
import { ComparisonKind } from '../../src/ViewModel/Encounter/Note/Value/ComparisonKind';
import { ComparisonResultView } from '../../src/ViewModel/Encounter/Note/Value/ComparisonResultView';
import { ComparisonStatusView } from '../../src/ViewModel/Encounter/Note/Value/ComparisonStatusView';
import { DraftView } from '../../src/ViewModel/Encounter/Note/Value/DraftView';
import { MatchedNoteView } from '../../src/ViewModel/Encounter/Note/Value/MatchedNoteView';
import { SaidPassageView } from '../../src/ViewModel/Encounter/Note/Value/SaidPassageView';

const LL = new Localization().getLL();
const SUBTITLE = 'Sujet Lotus · mercredi 4 nov.';
const noop = (): void => {};

const meta: Meta = { title: 'Screen/Encounter note' };

export default meta;

export const Draft: StoryObj = {
    render: (): React.JSX.Element => (
        <DraftScreen
            view={new DraftView(SUBTITLE, LL.encounterNote.notSaved(), LL.encounterNote.footnoteSample(), true)}
            text={'Sommeil en progrès.\nReparler du travail.'}
            onChangeText={noop}
        />
    ),
};

export const Result: StoryObj = {
    render: (): React.JSX.Element => (
        <ComparisonScreen
            view={
                new ComparisonResultView(
                    SUBTITLE,
                    [new SaidPassageView('Travail', '03:26', '« Je n’ai pas répondu à ses messages. »', 206_000, false)],
                    ['Penser à proposer un carnet.'],
                    [new MatchedNoteView('Sommeil en progrès.', '01:12 · « Je dors un peu mieux. »')],
                    true,
                )
            }
        />
    ),
};

export const Waiting: StoryObj = {
    render: (): React.JSX.Element => (
        <ComparisonScreen
            view={
                new ComparisonStatusView(
                    ComparisonKind.Waiting,
                    SUBTITLE,
                    LL.noteComparison.waitingTitle(),
                    LL.noteComparison.waitingBody(),
                    null,
                    true,
                )
            }
        />
    ),
};

export const Identical: StoryObj = {
    render: (): React.JSX.Element => (
        <ComparisonScreen
            view={
                new ComparisonStatusView(
                    ComparisonKind.Identical,
                    SUBTITLE,
                    LL.noteComparison.identicalTitle(),
                    LL.noteComparison.identicalBody(),
                    null,
                    true,
                )
            }
        />
    ),
};

export const Running: StoryObj = {
    render: (): React.JSX.Element => (
        <ComparisonScreen
            view={
                new ComparisonStatusView(
                    ComparisonKind.Running,
                    SUBTITLE,
                    LL.noteComparison.runningTitle(),
                    LL.noteComparison.runningBody(),
                    null,
                    true,
                )
            }
        />
    ),
};

export const Failed: StoryObj = {
    render: (): React.JSX.Element => (
        <ComparisonScreen
            view={
                new ComparisonStatusView(
                    ComparisonKind.Failed,
                    SUBTITLE,
                    LL.noteComparison.failedTitle(),
                    LL.noteComparison.failedBody(),
                    LL.shell.retry(),
                    true,
                )
            }
        />
    ),
};
