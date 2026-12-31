/** The chronological rows: a presence with its passages, a single absence,
 * consecutive absences folded into one row, or an encounter not indexed yet. */
export enum EvolutionEntryKind {
    Present = 'present',
    AbsentSingle = 'absent-single',
    AbsentGroup = 'absent-group',
    NotReady = 'not-ready',
}
