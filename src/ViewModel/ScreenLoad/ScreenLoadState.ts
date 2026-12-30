import type { ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { FailedScreen } from './FailedScreen';
import { LoadingScreen } from './LoadingScreen';
import { ReadyScreen } from './ReadyScreen';
import type { ScreenLoad } from './ScreenLoad';

/**
 * ScreenLoadState - one screen's load state over its single observable.
 * Legend-State distributes an Observable over a union into a union of
 * observables; the one cast that types the load state lives here, shared by
 * every screen.
 */
export class ScreenLoadState<TView> {
    public readonly load$: ObservableObject<ScreenLoad<TView>>;

    public constructor() {
        this.load$ = observable<ScreenLoad<TView>>(new LoadingScreen()) as unknown as ObservableObject<
            ScreenLoad<TView>
        >;
    }

    public showFailed(message: string): void {
        this.load$.set(new FailedScreen(message));
    }

    public showLoading(): void {
        this.load$.set(new LoadingScreen());
    }

    public showReady(view: TView): void {
        this.load$.set(new ReadyScreen(view));
    }
}
