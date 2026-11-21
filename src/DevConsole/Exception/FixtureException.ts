import { AbstractDevConsoleException } from './AbstractDevConsoleException';

/** A pushed fixture file is missing or invalid, or a fixture could not be seeded. */
export class FixtureException extends AbstractDevConsoleException {}
