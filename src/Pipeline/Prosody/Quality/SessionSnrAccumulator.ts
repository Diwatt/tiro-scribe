import { AudioFormat } from '@/Core/AudioFormat';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { Statistics } from '@/Math';
import { IntensitySummary } from '../Turn/Value/IntensitySummary';
import { SessionSnrReading } from './Value/SessionSnrReading';

/** Role of one analysis frame against the vad phrase map. */
enum SessionFrameRole {
    NearSpeech = 'near-speech',
    Silence = 'silence',
    Speech = 'speech',
}

/**
 * SessionSnrAccumulator - the streaming quality accumulator: every 25 ms frame
 * is classified against the vad phrases and the reading is median speech level
 * minus p20 silence floor. Digital silence stays out of the floor; fewer than
 * 50 valid silence frames leave the floor unknown.
 */
export class SessionSnrAccumulator {
    public static readonly FRAME_MS = 25;
    public static readonly HOP_MS = 10;
    public static readonly SPEECH_MARGIN_MS = 200;
    public static readonly DIGITAL_SILENCE_DBFS = -119;
    public static readonly MIN_SILENCE_FRAMES = 50;

    private readonly phrases: readonly SpokenPhrase[];
    private readonly silenceLevels: number[] = [];
    private readonly speechLevels: number[] = [];
    private phraseIndex = 0;

    public constructor(phrases: readonly SpokenPhrase[]) {
        this.phrases = [...phrases].sort((first, second) => first.getStartMs() - second.getStartMs());
    }

    public addChunk(samples: Float32Array, chunkStartMs: number): void {
        const windowSamples = Math.round(AudioFormat.getNbSamplesOf(SessionSnrAccumulator.FRAME_MS));
        const hopSamples = Math.round(AudioFormat.getNbSamplesOf(SessionSnrAccumulator.HOP_MS));
        for (let offset = 0; offset + windowSamples <= samples.length; offset += hopSamples) {
            const centerMs = chunkStartMs + AudioFormat.getDurationMsOf(offset + windowSamples / 2);
            const level = IntensitySummary.getRmsDbfsOf(samples, offset, windowSamples);
            const role = this.classifyFrame(centerMs);
            if (role === SessionFrameRole.Speech) {
                this.speechLevels.push(level);
                continue;
            }
            if (role === SessionFrameRole.Silence && level > SessionSnrAccumulator.DIGITAL_SILENCE_DBFS) {
                this.silenceLevels.push(level);
            }
        }
    }

    public getReading(): SessionSnrReading {
        const speechLevelDbfs =
            this.speechLevels.length === 0 ? null : Statistics.getMedianOf(this.speechLevels);
        const noiseFloorDbfs =
            this.silenceLevels.length < SessionSnrAccumulator.MIN_SILENCE_FRAMES
                ? null
                : Statistics.getPercentileOf(this.silenceLevels, 20);
        const snrDb =
            speechLevelDbfs === null || noiseFloorDbfs === null ? null : speechLevelDbfs - noiseFloorDbfs;

        return new SessionSnrReading(snrDb, speechLevelDbfs, noiseFloorDbfs);
    }

    private classifyFrame(centerMs: number): SessionFrameRole {
        const marginMs = SessionSnrAccumulator.SPEECH_MARGIN_MS;
        while (this.phraseIndex < this.phrases.length) {
            const phrase = this.phrases[this.phraseIndex] as SpokenPhrase;
            if (centerMs > phrase.getEndMs() + marginMs) {
                this.phraseIndex += 1;
                continue;
            }
            break;
        }
        const phrase = this.phrases[this.phraseIndex];
        if (phrase === undefined) {
            return SessionFrameRole.Silence;
        }
        if (centerMs >= phrase.getStartMs() && centerMs <= phrase.getEndMs()) {
            return SessionFrameRole.Speech;
        }
        if (centerMs >= phrase.getStartMs() - marginMs) {
            return SessionFrameRole.NearSpeech;
        }

        return SessionFrameRole.Silence;
    }
}
