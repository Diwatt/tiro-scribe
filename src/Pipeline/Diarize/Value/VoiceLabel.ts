/**
 * VoiceLabel - the two speaker labels the diarization names voices with: the
 * encounter voice closest to the enrolled therapist biocode becomes the
 * therapist's, every other voice - and every doubted case - stays the
 * patient's (clinical invariant: doubt never names a therapist).
 */
export class VoiceLabel {
    public static readonly THERAPIST = 'therapist';
    public static readonly PATIENT = 'patient';
}
