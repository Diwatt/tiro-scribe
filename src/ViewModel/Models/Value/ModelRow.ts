import type { ModelGroupKey } from './ModelGroupKey';

/** Live state of one models-screen row. */
export enum ModelRowState {
    Pending = 'pending',
    Downloading = 'downloading',
    Ready = 'ready',
    Failed = 'failed',
}

/** One models-screen row: its group, its real model names and size, and its live state. */
export class ModelRow {
    public constructor(
        public readonly key: ModelGroupKey,
        public readonly title: string,
        public readonly detail: string,
        public readonly state: ModelRowState,
        public readonly stateLabel: string,
        public readonly progress: number,
        public readonly sizeLabel: string,
    ) {}

    public isFailed(): boolean {
        return this.state === ModelRowState.Failed;
    }
}
