import type React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LoadFailureScreen } from '@/Screen/LoadFailureScreen';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { FailedScreen } from '@/ViewModel/ScreenLoad/FailedScreen';
import { LoadingScreen } from '@/ViewModel/ScreenLoad/LoadingScreen';
import { ReadyScreen } from '@/ViewModel/ScreenLoad/ReadyScreen';

interface RenderedElement {
    type: unknown;
    props: Record<string, unknown>;
}

const makeFrame = <TView,>(load: FailedScreen | LoadingScreen | ReadyScreen<TView>, children: (view: TView) => React.JSX.Element) =>
    ScreenLoadFrame({ load, onRetry: jest.fn(), onBack: jest.fn(), children }) as unknown as RenderedElement;

describe('ScreenLoadFrame', () => {
    it('renders the spinner while the screen loads', () => {
        const element = makeFrame(new LoadingScreen(), jest.fn());

        expect(element.type).toBe(View);
        expect((element.props.children as RenderedElement).type).toBe(ActivityIndicator);
    });

    it('renders the failure screen with the translated message and its actions', () => {
        const onRetry = jest.fn();
        const onBack = jest.fn();
        const element = ScreenLoadFrame({
            load: new FailedScreen('La recherche n’a pas abouti'),
            onRetry,
            onBack,
            children: jest.fn(),
        }) as unknown as RenderedElement;

        expect(element.type).toBe(LoadFailureScreen);
        expect(element.props.message).toBe('La recherche n’a pas abouti');
        expect(element.props.onRetry).toBe(onRetry);
        expect(element.props.onBack).toBe(onBack);
    });

    it('renders the ready view through its render prop', () => {
        const children = jest.fn(() => ({ type: 'screen' }) as unknown as React.JSX.Element);

        const element = makeFrame(new ReadyScreen('screen'), children);

        expect(element.type).toBe('screen');
        expect(children).toHaveBeenCalledWith('screen');
    });
});
