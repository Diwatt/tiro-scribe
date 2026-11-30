import { type SmokeCheck, SmokeCheckStatus } from './SmokeCheck';

/** Observable state of one checks-driven bench: its rows, the loading flag and the run error. */
export class BenchCheckSnapshot {
    public constructor(
        public readonly checks: readonly SmokeCheck[] = [],
        public readonly isLoading: boolean = false,
        public readonly error: string | null = null,
    ) {}

    /** Failed as soon as one check failed, passed only when every check passed. */
    public getVerdict(): SmokeCheckStatus {
        if (this.checks.some((check) => check.status === SmokeCheckStatus.Failed)) {
            return SmokeCheckStatus.Failed;
        }
        if (this.checks.length > 0 && this.checks.every((check) => check.status === SmokeCheckStatus.Passed)) {
            return SmokeCheckStatus.Passed;
        }

        return SmokeCheckStatus.Pending;
    }
}
