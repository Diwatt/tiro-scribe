import { PipelineException } from '@/Exception';

/**
 * ReservedModels - the loaded models an execution holds reserved from the
 * budget: a frozen view captured at the grant, typed through get<TModel>. The
 * budget never evicts a reserved model; the reservation ends at the settle.
 */
export class ReservedModels {
    private constructor(private readonly entries: ReadonlyMap<string, unknown>) {}

    public static create(loaded: ReadonlyMap<string, unknown>): ReservedModels {
        return new ReservedModels(new Map(loaded));
    }

    public get<TModel>(modelId: string): TModel {
        const model = this.entries.get(modelId);
        if (model === undefined) {
            throw new PipelineException(`ReservedModels holds no model ${modelId}`);
        }

        return model as TModel;
    }
}
