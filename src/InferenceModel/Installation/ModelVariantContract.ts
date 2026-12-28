import type { ModelConfig } from '@/Api';
import { AsrEngineProfile } from '../Asr/Contract/AsrEngineProfile';

/**
 * ModelVariantContract - the catalogue variants this build of the app can run.
 * An entry outside the contract describes artifacts whose tensor shapes no
 * longer match the model that feeds them, so the resolver rejects the entry
 * and refreshes from the catalogue instead of loading an incompatible program.
 */
export class ModelVariantContract {
    public static readonly EMBEDDING_CAPABILITY = 'embedding';
    public static readonly EMBEDDING_VARIANT_ID = 'paraphrase-multilingual-minilm-l12-v2';
    public static readonly LLM_CAPABILITY = 'llm';
    public static readonly LLM_VARIANT_ID = 'gemma-4-e2b';
    public static readonly PITCH_CAPABILITY = 'pitch';
    public static readonly PITCH_VARIANT_ID = 'crepe-tiny';
    public static readonly SPEAKER_ID_CAPABILITY = 'speaker_id';
    public static readonly SPEAKER_ID_VARIANT_ID = 'voxceleb-campp-250f-pte';
    public static readonly VAD_CAPABILITY = 'vad';
    public static readonly VAD_VARIANT_ID = 'silero-vad-v6.3';

    /** The variant each single-variant capability is contracted to. */
    private static readonly EXPECTED_VARIANT_IDS: ReadonlyMap<string, string> = new Map([
        [ModelVariantContract.SPEAKER_ID_CAPABILITY, ModelVariantContract.SPEAKER_ID_VARIANT_ID],
        [ModelVariantContract.VAD_CAPABILITY, ModelVariantContract.VAD_VARIANT_ID],
        [ModelVariantContract.PITCH_CAPABILITY, ModelVariantContract.PITCH_VARIANT_ID],
        [ModelVariantContract.LLM_CAPABILITY, ModelVariantContract.LLM_VARIANT_ID],
        [ModelVariantContract.EMBEDDING_CAPABILITY, ModelVariantContract.EMBEDDING_VARIANT_ID],
    ]);

    /** The variant a single-capability contract demands, null for the
     * multi-variant ASR capability and for any capability without a contract. */
    public static getExpectedVariantIdOf(capability: string): string | null {
        return ModelVariantContract.EXPECTED_VARIANT_IDS.get(capability) ?? null;
    }

    /** Whether this build can run the entry: a capability without a contract
     * stays accepted, so a new capability never requires a change here. */
    public static isCompatible(config: ModelConfig): boolean {
        if (config.capability === AsrEngineProfile.CAPABILITY) {
            return AsrEngineProfile.fromCatalogueVariantId(config.id) != null;
        }
        const expectedVariantId = ModelVariantContract.EXPECTED_VARIANT_IDS.get(config.capability);

        return expectedVariantId == null || config.id === expectedVariantId;
    }
}
