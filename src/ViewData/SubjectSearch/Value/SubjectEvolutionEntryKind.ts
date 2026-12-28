/** The three chronological evolution rows: a presence with its best passage,
 * a single absence, or consecutive absences folded into one row. */
export enum SubjectEvolutionEntryKind {
    Present = 'present',
    AbsentSingle = 'absent-single',
    AbsentGroup = 'absent-group',
}
