import { ScreenLoadVerdict } from './ScreenLoadVerdict';

/** The screen loaded: its view is everything the screen renders. */
export class ReadyScreen<TView> {
    public readonly verdict = ScreenLoadVerdict.Ready;

    public constructor(public readonly view: TView) {}
}
