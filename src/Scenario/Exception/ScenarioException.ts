import { TiroScribeException } from '@/Exception';

/** ScenarioException - a failure of the scenario pack loader: unreadable pack,
 * unsupported WAV, missing therapist or a session the pipeline never closed. */
export class ScenarioException extends TiroScribeException {}
