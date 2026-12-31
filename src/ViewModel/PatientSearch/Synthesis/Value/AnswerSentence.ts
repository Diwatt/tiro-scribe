/** One sentence of the answer with the number of the source it rests on. */
export class AnswerSentence {
    public constructor(
        public readonly text: string,
        public readonly sourceNumber: number,
    ) {}
}
