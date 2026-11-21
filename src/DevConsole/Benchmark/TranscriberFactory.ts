import type { Transcriber } from './Transcriber';

/** Loads a model and wraps it as a {@link Transcriber}; the load time is part of the benchmark. */
export interface TranscriberFactory {
    create(): Promise<Transcriber>;
}
