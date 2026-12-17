import type { BuildingVoiceReading } from './BuildingVoiceReading';
import type { ComparedVoiceReading } from './ComparedVoiceReading';
import type { NotComparableVoiceReading } from './NotComparableVoiceReading';
import type { ProcessingVoiceReading } from './ProcessingVoiceReading';
import type { UnavailableVoiceReading } from './UnavailableVoiceReading';

/** Everything the Voice tab shows for one encounter, discriminated on its verdict. */
export type VoiceReading =
    | BuildingVoiceReading
    | ComparedVoiceReading
    | NotComparableVoiceReading
    | ProcessingVoiceReading
    | UnavailableVoiceReading;
