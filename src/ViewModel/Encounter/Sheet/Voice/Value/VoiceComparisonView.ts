import type { BuildingVoiceView } from './BuildingVoiceView';
import type { ComparedVoiceView } from './ComparedVoiceView';
import type { NotComparableVoiceView } from './NotComparableVoiceView';
import type { ProcessingVoiceView } from './ProcessingVoiceView';
import type { UnavailableVoiceView } from './UnavailableVoiceView';

/** Everything the Voice tab shows for one encounter, discriminated on its verdict. */
export type VoiceComparisonView =
    | BuildingVoiceView
    | ComparedVoiceView
    | NotComparableVoiceView
    | ProcessingVoiceView
    | UnavailableVoiceView;
