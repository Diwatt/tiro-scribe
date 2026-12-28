import { ModelInstallStatus } from './ModelInstallStatus';

/** Overall model installation reading: state, catalogue sizes and weighted progress. */
export class ModelInstallSummary {
    public constructor(
        public readonly status: ModelInstallStatus,
        public readonly downloadedBytes: number,
        public readonly totalBytes: number,
    ) {}

    /** Global progress from 0 to 1 across every required model. */
    public getProgress(): number {
        if (this.status === ModelInstallStatus.Ready) {
            return 1;
        }
        if (this.totalBytes <= 0) {
            return 0;
        }

        return Math.min(1, Math.max(0, this.downloadedBytes / this.totalBytes));
    }

    /** Recording stays blocked until every required model is installed. */
    public isBlocked(): boolean {
        return this.status !== ModelInstallStatus.Ready;
    }
}
