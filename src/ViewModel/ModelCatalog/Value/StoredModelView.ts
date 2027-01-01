/** One installed-model row of the storage screen: title, real model names and real size. */
export class StoredModelView {
    public constructor(
        public readonly title: string,
        public readonly detail: string,
        public readonly value: string,
    ) {}
}
