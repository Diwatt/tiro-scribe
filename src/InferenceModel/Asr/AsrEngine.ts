import type { AsrEngineSpec } from './Contract/AsrEngineSpec';
import type { AsrTranscriptionRequest } from './Contract/AsrTranscriptionRequest';
import type { AsrTranscription } from './Contract/AsrTranscription';

/**
 * AsrEngine - model-agnostic ASR contract the pipeline depends on. An engine
 * pads the handed audio up to its fixed input length itself, so callers may
 * pass any audio up to profile.maxAudioMs. The transcript language is
 * always imposed by the caller (AsrTranscriptionRequest.language) — an engine
 * never free-detects one. One instance transcribes inputs one after the
 * other; initialize/dispose drive the model lifecycle.
 */
export interface AsrEngine {
    getProfile(): AsrEngineSpec;

    initialize(): Promise<void>;

    isReady(): Promise<boolean>;

    dispose(): Promise<void>;

    transcribe(audio: Float32Array, options: AsrTranscriptionRequest): Promise<AsrTranscription>;
}
