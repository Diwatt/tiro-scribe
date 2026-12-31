/** Secondary states of the subject search: nothing found, a single encounter,
 * a failure or an unavailable embedding model. */
export enum NoticeKind {
    Empty = 'empty',
    SingleEncounter = 'single-encounter',
    Failure = 'failure',
    ModelUnavailable = 'model-unavailable',
}
