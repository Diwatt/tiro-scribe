import { PipelineException } from '@/Exception';

/**
 * VadFramer - frames free-size stream chunks into whole VAD frames
 * (windowSamples each), carrying leftover samples across chunks so nothing is
 * lost or duplicated. The final leftover samples are returned by
 * takeLeftover() at the end of the stream.
 */
export class VadFramer {
    private leftover: Float32Array = new Float32Array(0);

    public constructor(private readonly windowSamples: number) {
        if (windowSamples <= 0) {
            throw new PipelineException(`VadFramer requires a positive frame size, got ${windowSamples}`);
        }
    }

    public frame(samples: Float32Array): Float32Array[] {
        const merged = this.leftover.length === 0 ? samples : VadFramer.concat([this.leftover, samples]);
        const nbFrames = Math.floor(merged.length / this.windowSamples);
        const frames: Float32Array[] = [];

        for (let index = 0; index < nbFrames; index += 1) {
            const start = index * this.windowSamples;
            frames.push(merged.subarray(start, start + this.windowSamples));
        }

        this.leftover = VadFramer.copy(merged.subarray(nbFrames * this.windowSamples));

        return frames;
    }

    /**
     * End of the stream: returns the leftover samples that never filled a
     * whole frame (empty when everything was framed), and clears them.
     */
    public takeLeftover(): Float32Array {
        const leftover = this.leftover;
        this.leftover = new Float32Array(0);

        return leftover;
    }

    public reset(): void {
        this.leftover = new Float32Array(0);
    }

    private static concat(parts: Float32Array[]): Float32Array {
        let total = 0;
        for (const part of parts) {
            total += part.length;
        }

        const merged = new Float32Array(total);
        let offset = 0;

        for (const part of parts) {
            merged.set(part, offset);
            offset += part.length;
        }

        return merged;
    }

    private static copy(samples: Float32Array): Float32Array {
        const copy = new Float32Array(samples.length);
        copy.set(samples);

        return copy;
    }
}
