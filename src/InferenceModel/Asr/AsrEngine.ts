import type { AsrEngineSpec } from './Contract/AsrEngineSpec';
import type { AsrTranscriptionRequest } from './Contract/AsrTranscriptionRequest';
import type { AsrTranscription } from './Contract/AsrTranscription';

/**
 * AsrEngine - model-agnostic ASR contract: an engine pads to its fixed input
 * length itself, so callers pass any audio up to profile.maxAudioMs, and the
 * transcript language is always imposed, never free-detected. Transcriptions
 * run one at a time; initialize/dispose drive the model lifecycle.
 */
export interface AsrEngine {
    getProfile(): AsrEngineSpec;

    initialize(): Promise<void>;

    isReady(): Promise<boolean>;

    dispose(): Promise<void>;

    transcribe(audio: Float32Array, options: AsrTranscriptionRequest): Promise<AsrTranscription>;
}
