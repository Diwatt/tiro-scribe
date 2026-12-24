import { AsrEngineKind } from './AsrEngineKind';

/**
 * AsrEngineProfile - the static capabilities of one ASR engine family: its
 * catalogue variant, audio envelope, packing cap, reserved RAM and step
 * model-version keys.
 */
export class AsrEngineProfile {
    public static readonly CAPABILITY = 'asr';
    public static readonly PARAKEET_ULTRA = new AsrEngineProfile(
        AsrEngineKind.ParakeetUltra,
        'asr-parakeet-ultra-int8',
        28_000,
        500,
        1_300_000_000,
        'parakeet-ultra-int8@8da8w',
        'segment-plan@v4-parakeet-ultra',
    );
    public static readonly WHISPER = new AsrEngineProfile(
        AsrEngineKind.Whisper,
        'asr-whisper-large-v3-turbo-int8',
        30_000,
        1_000,
        1_600_000_000,
        'whisper-large-v3-turbo-int8@8da8w-v2',
        'segment-plan@v4',
    );

    public readonly maxWindowMs: number;

    public constructor(
        public readonly kind: AsrEngineKind,
        public readonly catalogueVariantId: string,
        public readonly maxAudioMs: number,
        public readonly tailMarginMs: number,
        public readonly estimatedRamBytes: number,
        public readonly modelVersion: string,
        public readonly segmentPlanVersion: string,
    ) {
        this.maxWindowMs = maxAudioMs - tailMarginMs;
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

    public static getOf(kind: AsrEngineKind): AsrEngineProfile {
        return kind === AsrEngineKind.ParakeetUltra ? AsrEngineProfile.PARAKEET_ULTRA : AsrEngineProfile.WHISPER;
    }
}
