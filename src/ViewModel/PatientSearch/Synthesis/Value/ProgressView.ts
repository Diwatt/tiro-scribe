import { StageKind } from './StageKind';

/** The synthesis being written: its step, and what stays possible meanwhile. Never a percentage. */
export class ProgressView {
    public readonly kind = StageKind.Progress;

    public constructor(
        public readonly title: string,
        public readonly detail: string,
    ) {}
}
