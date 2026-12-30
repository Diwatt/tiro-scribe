import type { VoiceAspect } from './VoiceAspect';

/** One aspect of the voice that stays within the habit, named as the Voice tab shows it. */
export class VoiceUsualAspectView {
    public constructor(
        public readonly aspect: VoiceAspect,
        public readonly label: string,
    ) {}
}
