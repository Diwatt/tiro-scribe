/** The one-line readiness of the search: being prepared, or already usable on
 * a part of the subject's encounters. */
export class PreparationView {
    public constructor(
        public readonly label: string,
        public readonly isInProgress: boolean,
    ) {}
}
