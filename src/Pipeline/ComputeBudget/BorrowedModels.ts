import { PipelineException } from '@/Exception';

/**
 * BorrowedModels - the loaded models an execution borrows from the budget: a
 * frozen view captured at the grant, typed through get<TModel>. The budget
 * never evicts a borrowed model; the borrow ends at the report.
 */
export class BorrowedModels {
    private constructor(private readonly entries: ReadonlyMap<string, unknown>) {}

    public static create(loaded: ReadonlyMap<string, unknown>): BorrowedModels {
        return new BorrowedModels(new Map(loaded));
    }

    public isEmpty(): boolean {
        return this.entries.size === 0;
    }

    public get<TModel>(modelId: string): TModel {
        const model = this.entries.get(modelId);
        if (model === undefined) {
            throw new PipelineException(`BorrowedModels holds no model ${modelId}`);
        }

        return model as TModel;
    }
}
