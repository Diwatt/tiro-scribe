/** Secondary states of the subject search: nothing found, a failure or an
 * unavailable embedding model. */
export enum NoticeKind {
    Empty = 'empty',
    Failure = 'failure',
    ModelUnavailable = 'model-unavailable',
}
