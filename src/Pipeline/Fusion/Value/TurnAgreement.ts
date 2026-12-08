/**
 * TurnAgreement - the outcome of one reference turn against one track: the two
 * agree word for word, they diverge, or the track had nothing to say over the
 * turn.
 */
export enum TurnAgreement {
    Agreed = 'agreed',
    Divergent = 'divergent',
    ReferenceOnly = 'reference-only',
}
