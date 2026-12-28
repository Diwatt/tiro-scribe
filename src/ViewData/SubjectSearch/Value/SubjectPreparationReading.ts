/** The partial readiness notice shown while some of the subject's encounters
 * are not indexed yet: the search still works on the ready ones. */
export class SubjectPreparationReading {
    public constructor(
        public readonly title: string,
        public readonly body: string,
    ) {}
}
