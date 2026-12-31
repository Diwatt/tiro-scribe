import type { NamedPatient } from './NamedPatient';
import type { NumberedPatient } from './NumberedPatient';

/** The patient a subject reads by, named or numbered; null while the encounter
 * has no known patient. Narrowed on `verdict`. */
export type EncounterPatient = NamedPatient | NumberedPatient;
