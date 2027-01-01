import type { ParakeetDecoder } from './ParakeetDecoder';
import type { ParakeetEncoder } from './ParakeetEncoder';
import type { ParakeetJoint } from './ParakeetJoint';
import type { ParakeetUltraSetting } from './Value/ParakeetUltraSetting';
import { TdtDecodeResult } from './Value/TdtDecodeResult';
import { TdtFrameDecision } from './Value/TdtFrameDecision';
import { TdtLoopResult } from './Value/TdtLoopResult';
import { TdtLoopStep } from './Value/TdtLoopStep';

/**
 * TdtGreedyDecoder - the greedy TDT loop of one segment: encoder frames scored
 * against the running decoder state, bounded to the real frames plus margin.
 */
export class TdtGreedyDecoder {
    /** Encoder frames decoded past the real audio when the loop is bounded. */
    public static readonly END_MARGIN_FRAMES = 2;

    public constructor(
        private readonly encoder: ParakeetEncoder,
        private readonly decoder: ParakeetDecoder,
        private readonly joint: ParakeetJoint,
        private readonly setting: ParakeetUltraSetting,
    ) {}

    public async decode(melValues: Float32Array, realFrames: number): Promise<TdtDecodeResult> {
        const encodeStartedAtMs = Date.now();
        const encodings = await this.encoder.encode(melValues);
        const encodeMs = Date.now() - encodeStartedAtMs;
        const decodeStartedAtMs = Date.now();
        const loop = await this.runLoop(
            encodings,
            this.getMaxFrames(encodings.length, realFrames),
        );
        const decodeMs = Date.now() - decodeStartedAtMs;

        return new TdtDecodeResult(loop.tokenIds, loop.frameIndexes, loop.nbSteps, encodeMs, decodeMs);
    }

    private getLoopStep(decision: TdtFrameDecision, frameEmissions: number): TdtLoopStep {
        if (decision.tokenId === this.setting.decoding.blankTokenId) {
            const advanceFrames = decision.durationFrames === 0 ? 1 : decision.durationFrames;

            return new TdtLoopStep(advanceFrames, 0);
        }
        const nextFrameEmissions = frameEmissions + 1;
        if (decision.durationFrames === 0 && nextFrameEmissions >= this.setting.decoding.maxSymbolsPerStep) {
            return new TdtLoopStep(1, 0);
        }

        return new TdtLoopStep(decision.durationFrames, nextFrameEmissions);
    }

    private getMaxFrames(nbEncodedValues: number, realFrames: number): number {
        const nbEncodedFrames = Math.floor(nbEncodedValues / this.setting.geometry.decoderHiddenSize);
        const nbRealFrames = Math.ceil(realFrames / this.setting.geometry.subsamplingFactor);

        return Math.min(nbEncodedFrames, nbRealFrames + TdtGreedyDecoder.END_MARGIN_FRAMES);
    }

    private async runLoop(encodings: Float32Array, maxFrames: number): Promise<TdtLoopResult> {
        const hiddenSize = this.setting.geometry.decoderHiddenSize;
        await this.decoder.resetState();
        let prediction = await this.decoder.step(this.setting.decoding.decoderStartTokenId);
        let lastToken = this.setting.decoding.blankTokenId;
        let frameIndex = 0;
        let frameEmissions = 0;
        let nbSteps = 0;
        const tokenIds: number[] = [];
        const frameIndexes: number[] = [];

        while (frameIndex < maxFrames) {
            if (lastToken !== this.setting.decoding.blankTokenId) {
                prediction = await this.decoder.step(lastToken);
            }
            const frame = encodings.subarray(frameIndex * hiddenSize, frameIndex * hiddenSize + hiddenSize);
            const decision = await this.scoreFrame(prediction, frame);
            if (decision.tokenId !== this.setting.decoding.blankTokenId) {
                tokenIds.push(decision.tokenId);
                frameIndexes.push(frameIndex);
            }
            const step = this.getLoopStep(decision, frameEmissions);
            frameEmissions = step.frameEmissions;
            frameIndex += step.advanceFrames;
            lastToken = decision.tokenId;
            nbSteps += 1;
        }

        return new TdtLoopResult(tokenIds, frameIndexes, nbSteps);
    }

    private async scoreFrame(prediction: Float32Array, frame: Float32Array): Promise<TdtFrameDecision> {
        const logits = await this.joint.score(prediction, frame);
        const tokenId = TdtGreedyDecoder.argmax(logits, 0, this.setting.decoding.vocabSize);
        const durationClass =
            TdtGreedyDecoder.argmax(
                logits,
                this.setting.decoding.vocabSize,
                this.setting.decoding.vocabSize + this.setting.decoding.nbDurationClasses,
            ) - this.setting.decoding.vocabSize;

        return new TdtFrameDecision(tokenId, this.setting.decoding.durations[durationClass] ?? 0);
    }

    private static argmax(logits: Float32Array, start: number, end: number): number {
        let bestIndex = start;
        let bestValue = logits[start] ?? Number.NEGATIVE_INFINITY;
        for (let index = start + 1; index < end; index++) {
            const value = logits[index] ?? Number.NEGATIVE_INFINITY;
            if (value > bestValue) {
                bestValue = value;
                bestIndex = index;
            }
        }

        return bestIndex;
    }
}
