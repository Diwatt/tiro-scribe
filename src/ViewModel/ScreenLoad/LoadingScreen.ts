import { ScreenLoadVerdict } from './ScreenLoadVerdict';

/** The screen is loading its data: nothing is displayed yet. */
export class LoadingScreen {
    public readonly verdict = ScreenLoadVerdict.Loading;
}
