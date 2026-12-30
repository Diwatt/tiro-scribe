import type { NamedSubject } from './NamedSubject';
import type { NumberedSubject } from './NumberedSubject';

/** The patient a subject reads by, named or numbered; null while the encounter
 * has no known patient. Narrowed on `verdict`. */
export type EncounterSubject = NamedSubject | NumberedSubject;
