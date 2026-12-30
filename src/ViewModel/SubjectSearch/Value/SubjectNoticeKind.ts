/** Secondary states of the subject search: preparation, nothing found, a
 * single encounter, a failure or an unavailable embedding model. */
export enum SubjectNoticeKind {
    Preparing = 'preparing',
    Empty = 'empty',
    SingleEncounter = 'single-encounter',
    Failure = 'failure',
    ModelUnavailable = 'model-unavailable',
}
