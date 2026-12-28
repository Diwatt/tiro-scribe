import { WhisperTranscriber } from '../Whisper/WhisperTranscriber';
import { AsrEngineKind } from './AsrEngineKind';

/**
 * AsrEngineProfile - the static capabilities of one ASR engine family: its
 * catalogue variant, audio envelope, packing cap, phrase cap, cut tuning,
 * reserved RAM and step model-version keys.
 */
export class AsrEngineProfile {
    public static readonly CAPABILITY = 'asr';
    public static readonly PARAKEET_ULTRA = new AsrEngineProfile({
        kind: AsrEngineKind.ParakeetUltra,
        catalogueVariantId: 'asr-parakeet-ultra-int8',
        maxAudioMs: 28_000,
        tailMarginMs: 500,
        maxRunMs: 27_500,
        energySearchMs: 17_400,
        microPauseMinFrames: 4,
        tailPaddingMs: 448,
        estimatedRamBytes: 1_300_000_000,
        modelVersion: 'parakeet-ultra-int8@8da8w',
        segmentPlanVersion: 'segment-plan@v4-parakeet-ultra',
    });
    public static readonly WHISPER = new AsrEngineProfile({
        kind: AsrEngineKind.Whisper,
        catalogueVariantId: 'asr-whisper-large-v3-turbo-int8',
        maxAudioMs: 30_000,
        tailMarginMs: 1_000,
        maxRunMs: WhisperTranscriber.SEGMENT_MS,
        energySearchMs: 5_000,
        microPauseMinFrames: 0,
        tailPaddingMs: 200,
        estimatedRamBytes: 1_600_000_000,
        modelVersion: 'whisper-large-v3-turbo-int8@8da8w-v2',
        segmentPlanVersion: 'segment-plan@v4',
    });

    public readonly kind: AsrEngineKind;
    public readonly catalogueVariantId: string;
    public readonly maxAudioMs: number;
    public readonly maxWindowMs: number;
    public readonly tailMarginMs: number;
    public readonly maxRunMs: number;
    public readonly energySearchMs: number;
    public readonly microPauseMinFrames: number;
    public readonly tailPaddingMs: number;
    public readonly estimatedRamBytes: number;
    public readonly modelVersion: string;
    public readonly segmentPlanVersion: string;

    public constructor(profile: {
        kind: AsrEngineKind;
        catalogueVariantId: string;
        maxAudioMs: number;
        tailMarginMs: number;
        maxRunMs: number;
        energySearchMs: number;
        microPauseMinFrames: number;
        tailPaddingMs: number;
        estimatedRamBytes: number;
        modelVersion: string;
        segmentPlanVersion: string;
    }) {
        this.kind = profile.kind;
        this.catalogueVariantId = profile.catalogueVariantId;
        this.maxAudioMs = profile.maxAudioMs;
        this.maxWindowMs = profile.maxAudioMs - profile.tailMarginMs;
        this.tailMarginMs = profile.tailMarginMs;
        this.maxRunMs = profile.maxRunMs;
        this.energySearchMs = profile.energySearchMs;
        this.microPauseMinFrames = profile.microPauseMinFrames;
        this.tailPaddingMs = profile.tailPaddingMs;
        this.estimatedRamBytes = profile.estimatedRamBytes;
        this.modelVersion = profile.modelVersion;
        this.segmentPlanVersion = profile.segmentPlanVersion;
    }

    public static fromCatalogueVariantId(variantId: string): AsrEngineProfile | null {
        if (variantId === AsrEngineProfile.PARAKEET_ULTRA.catalogueVariantId) {
            return AsrEngineProfile.PARAKEET_ULTRA;
        }
        if (variantId === AsrEngineProfile.WHISPER.catalogueVariantId) {
            return AsrEngineProfile.WHISPER;
        }

        return null;
    }

    public static getProfile(kind: AsrEngineKind): AsrEngineProfile {
        return kind === AsrEngineKind.ParakeetUltra ? AsrEngineProfile.PARAKEET_ULTRA : AsrEngineProfile.WHISPER;
    }
}
