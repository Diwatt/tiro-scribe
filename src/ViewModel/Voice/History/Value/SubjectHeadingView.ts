/** The subject heading of the voice history screen: the title, its subtitle and
 * the context line of the headline card. */
export class SubjectHeadingView {
    public constructor(
        public readonly title: string,
        public readonly subtitle: string,
        public readonly context: string,
    ) {}
}
