import type { AsrEngineCapabilities } from './Engine/AsrEngineCapabilities';
import type { AsrTranscribeOptions } from './Engine/AsrTranscribeOptions';
import type { AsrTranscription } from './Engine/AsrTranscription';

/**
 * AsrEngine - model-agnostic ASR contract the pipeline depends on. An engine
 * pads the handed audio up to its fixed input length itself, so callers may
 * pass any audio up to capabilities.maxAudioMs. The transcript language is
 * always imposed by the caller (AsrTranscribeOptions.language) — an engine
 * never free-detects one. One instance transcribes inputs one after the
 * other; initialize/dispose drive the model lifecycle.
 */
export interface AsrEngine {
    getCapabilities(): AsrEngineCapabilities;

    initialize(): Promise<void>;

    isReady(): Promise<boolean>;

    dispose(): Promise<void>;

    transcribe(audio: Float32Array, options: AsrTranscribeOptions): Promise<AsrTranscription>;
}
