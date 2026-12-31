import { PipelineException } from '@/Exception';

/**
 * ReservedModelCollection - the loaded models an execution holds reserved from the
 * stepJobThrottler: a frozen view captured at the grant, typed through get<TModel>. The
 * throttle never frees a reserved model; the reservation ends when the finished
 * job is reported.
 */
export class ReservedModelCollection {
    private constructor(private readonly entries: ReadonlyMap<string, unknown>) {}

    public static create(loaded: ReadonlyMap<string, unknown>): ReservedModelCollection {
        return new ReservedModelCollection(new Map(loaded));
    }

    public get<TModel>(capability: string): TModel {
        const model = this.entries.get(capability);
        if (model === undefined) {
            throw new PipelineException(`ReservedModelCollection holds no ${capability} model`);
        }

        return model as TModel;
    }
}
