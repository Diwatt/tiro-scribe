import { FailedScreen } from '@/ViewModel/ScreenLoad/FailedScreen';
import { LoadingScreen } from '@/ViewModel/ScreenLoad/LoadingScreen';
import { ReadyScreen } from '@/ViewModel/ScreenLoad/ReadyScreen';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';

describe('ScreenLoadState', () => {
    it('starts loading', () => {
        const state = new ScreenLoadState<string>();

        expect(state.load$.get()).toBeInstanceOf(LoadingScreen);
        expect(state.load$.get().verdict).toBe(ScreenLoadVerdict.Loading);
    });

    it('publishes the ready view', () => {
        const state = new ScreenLoadState<string>();

        state.showReady('screen');

        const load = state.load$.get();
        expect(load).toBeInstanceOf(ReadyScreen);
        expect((load as ReadyScreen<string>).view).toBe('screen');
    });

    it('publishes the translated failure message', () => {
        const state = new ScreenLoadState<string>();

        state.showFailed('La recherche n’a pas abouti');

        const load = state.load$.get();
        expect(load).toBeInstanceOf(FailedScreen);
        expect((load as FailedScreen).message).toBe('La recherche n’a pas abouti');
    });

    it('goes back to loading', () => {
        const state = new ScreenLoadState<string>();
        state.showReady('screen');

        state.showLoading();

        expect(state.load$.get()).toBeInstanceOf(LoadingScreen);
    });
});
