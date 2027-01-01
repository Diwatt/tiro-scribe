import type { ModelConfigResolver } from '@/InferenceModel';
import type { DeviceModelReader } from '../../DeviceState/DeviceModelReader';
import type { EncounterAcousticQualityMeasurer } from '../../Prosody/Quality/EncounterAcousticQualityMeasurer';
import type { ProsodyTurnSelector } from '../../Prosody/Reading/ProsodyTurnSelector';
import type { SpeechTurnProsodyAnalyzer } from '../../Prosody/SpeechTurn/SpeechTurnProsodyAnalyzer';
import type { RecordingReaderCache } from '../../Recording/RecordingReaderCache';

/**
 * ProsodyInstrumentation - what the prosody step measures with: the recording
 * reader held open across jobs, the pitch model config, the turn route and
 * analyzer, the encounter quality measurer and the device model reader.
 */
export class ProsodyInstrumentation {
    public constructor(
        public readonly heldReader: RecordingReaderCache,
        public readonly modelConfigResolver: ModelConfigResolver,
        public readonly prosodyAnalyzer: SpeechTurnProsodyAnalyzer,
        public readonly turnSelector: ProsodyTurnSelector,
        public readonly acousticQualityMeasurer: EncounterAcousticQualityMeasurer,
        public readonly deviceModelReader: DeviceModelReader,
    ) {}
}
