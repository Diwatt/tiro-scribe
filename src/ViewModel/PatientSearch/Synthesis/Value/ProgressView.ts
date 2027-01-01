import { SynthesisPhase } from '../../Value/SynthesisPhase';

/** The synthesis being written: its step, and what stays possible meanwhile. Never a percentage. */
export class ProgressView {
    public readonly kind = SynthesisPhase.Progress;

    public constructor(
        public readonly title: string,
        public readonly detail: string,
    ) {}
}
