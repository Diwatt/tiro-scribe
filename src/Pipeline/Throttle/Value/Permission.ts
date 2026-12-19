import type { Postponement } from '../Postponement/Value/Postponement';
import type { Grant } from './Grant';
import type { Refusal } from './Refusal';

/** The throttle's answer to one job request: narrow it on `verdict`. The worker
 * reads it, never a device event; each variant carries the reason its logs need. */
export type Permission = Grant | Postponement | Refusal;
