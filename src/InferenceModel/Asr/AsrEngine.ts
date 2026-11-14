import type { AsrEngineProfile } from './Engine/AsrEngineProfile';
import type { AsrTranscribeOptions } from './Engine/AsrTranscribeOptions';
import type { AsrTranscription } from './Engine/AsrTranscription';

/**
 * AsrEngine - model-agnostic ASR contract the pipeline depends on. An engine
 * pads the handed audio up to its fixed input length itself, so callers may
 * pass any audio up to profile.maxAudioMs. The transcript language is
 * always imposed by the caller (AsrTranscribeOptions.language) — an engine
 * never free-detects one. One instance transcribes inputs one after the
 * other; initialize/dispose drive the model lifecycle.
 */
export interface AsrEngine {
    getProfile(): AsrEngineProfile;

    initialize(): Promise<void>;

    isReady(): Promise<boolean>;

    dispose(): Promise<void>;

    transcribe(audio: Float32Array, options: AsrTranscribeOptions): Promise<AsrTranscription>;
}
