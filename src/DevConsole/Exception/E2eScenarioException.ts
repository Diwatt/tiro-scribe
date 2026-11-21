import { AbstractDevConsoleException } from './AbstractDevConsoleException';

/** An E2E scenario could not set up or tear down its environment. */
export class E2eScenarioException extends AbstractDevConsoleException {}
