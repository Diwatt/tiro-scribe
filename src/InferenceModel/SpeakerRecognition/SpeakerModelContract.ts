/**
 * SpeakerModelContract - the speaker model generation the persisted voice
 * biocodes were measured with. A biocode from another generation (another
 * frame window or embedding space) is never compared with a fresh one:
 * consumers skip it and the therapist re-enrols.
 */
export class SpeakerModelContract {
    /** The active speaker model artifact identity (same bump as the diarization step). */
    public static readonly MODEL_VERSION = 'speaker-campp@1.2.0';

    public static isCompatible(storedModelVersion: string): boolean {
        return storedModelVersion === SpeakerModelContract.MODEL_VERSION;
    }
}
