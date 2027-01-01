import { SynthesisPhase } from '../../Value/SynthesisPhase';

/** The offer: what would be summarised, from which sources, and about how long it takes. */
export class LaunchView {
    public readonly kind = SynthesisPhase.Launch;

    public constructor(
        public readonly title: string,
        public readonly basisLabel: string,
        public readonly canUseSummaries: boolean,
    ) {}
}
