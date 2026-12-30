import { ScreenLoadVerdict } from './ScreenLoadVerdict';

/** The screen could not load its data: `message` is the translated sentence the failure screen shows. */
export class FailedScreen {
    public readonly verdict = ScreenLoadVerdict.Failed;

    public constructor(public readonly message: string) {}
}
