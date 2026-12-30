import type { FailedScreen } from './FailedScreen';
import type { LoadingScreen } from './LoadingScreen';
import type { ReadyScreen } from './ReadyScreen';

/** One screen's load state: still loading, failed, or ready with its view; narrowed on `verdict`. */
export type ScreenLoad<TView> = LoadingScreen | FailedScreen | ReadyScreen<TView>;
