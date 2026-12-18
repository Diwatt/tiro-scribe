/**
 * SpeechTurnProsodyAnalyzer tests: the analyzer slices the raw PCM into CREPE frames,
 * feeds every frame to the pitch model and reduces the three J5 groups. A
 * pure tone yields its own F0, silence and a too-short buffer yield zeroed
 * measures, never a NaN.
 */

import { Container } from '@/Core/Container';
import { AudioFormat } from '@/Core/AudioFormat';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { PitchConfig, PitchEstimate } from '@/InferenceModel/Pitch';
import type { Pitch } from '@/InferenceModel/Pitch';
import {
    HighFrequencyEnergyMeasurer,
    VoicePeriodicityMeasurer,
    SignalLevelMeasurer,
    SpeechTurnProsodyAnalyzer,
    SyllableCounter,
    SyllableFrameSequenceBuilder,
    WordBreaker,
} from '@/Pipeline';

const SAMPLE_RATE_HZ = AudioFormat.SAMPLE_RATE_HZ;
const FRAME_SAMPLES = 160;
const TONE_HZ = 200;
const TONE_AMPLITUDE = 0.5;

/** A pitch model that measures a pure tone by its zero crossings: the frames
 * the analyzer slices reach the model untouched, so the tone's own F0 comes
 * back on every voiced frame. */
class TonePitch {
    public readonly frameLengths: number[] = [];

    public getConfig(): PitchConfig {
        return new PitchConfig(SAMPLE_RATE_HZ, FRAME_SAMPLES, 360, 20, 32.7, 0.5);
    }

    public async run(frame: Float32Array): Promise<PitchEstimate> {
        this.frameLengths.push(frame.length);
        const hz = this.getHzOf(frame);

        return new PitchEstimate(hz, hz > 0 ? 0.9 : 0);
    }

    public asPitch(): Pitch {
        return this as unknown as Pitch;
    }

    private getHzOf(frame: Float32Array): number {
        let nbTransitions = 0;
        let lastSign = 0;
        for (let index = 0; index < frame.length; index++) {
            const sample = frame[index] as number;
            if (Math.abs(sample) < 1e-6) {
                continue;
            }
            const sign = sample > 0 ? 1 : -1;
            if (lastSign !== 0 && sign !== lastSign) {
                nbTransitions += 1;
            }
            lastSign = sign;
        }
        if (nbTransitions === 0) {
            return 0;
        }

        return ((nbTransitions + 1) / 2) * (SAMPLE_RATE_HZ / frame.length);
    }
}

const toneOf = (nbSamples: number): Float32Array => {
    const samples = new Float32Array(nbSamples);
    for (let index = 0; index < nbSamples; index++) {
        samples[index] = TONE_AMPLITUDE * Math.sin((2 * Math.PI * TONE_HZ * index) / SAMPLE_RATE_HZ);
    }

    return samples;
};

const turnOf = (text: string, durationMs: number): SpeechTurn =>
    new SpeechTurn('turn-1', 0, durationMs, text, 'patient', 0.9, 'fr', 0.8, 0);

describe('SpeechTurnProsodyAnalyzer', () => {
    const analyzer = (): SpeechTurnProsodyAnalyzer =>
        new SpeechTurnProsodyAnalyzer(
            Container.get(WordBreaker),
            new SyllableFrameSequenceBuilder(new SignalLevelMeasurer()),
            new SyllableCounter(),
            new SignalLevelMeasurer(),
            new HighFrequencyEnergyMeasurer(),
            new VoicePeriodicityMeasurer(),
        );

    it('measures a pure tone: expected F0, its intensity in dBFS and the turn rate', async () => {
        const pitch = new TonePitch();
        const prosody = await analyzer().analyze(
            toneOf(FRAME_SAMPLES * 10),
            turnOf('un deux trois quatre', 1_000),
            pitch.asPitch(),
        );

        expect(pitch.frameLengths).toHaveLength(10);
        expect(pitch.frameLengths.every((length) => length === FRAME_SAMPLES)).toBe(true);
        expect(prosody.pitch.nbFrames).toBe(10);
        expect(prosody.pitch.voicedRatio).toBe(1);
        expect(prosody.pitch.medianHz).toBeCloseTo(TONE_HZ, 3);
        expect(prosody.pitch.dispersionSemitones).toBeCloseTo(0, 3);
        expect(prosody.intensity.nbFrames).toBe(10);
        expect(prosody.intensity.averageDbfs).toBeCloseTo(20 * Math.log10(TONE_AMPLITUDE / Math.SQRT2), 3);
        expect(prosody.speechRate.nbWords).toBe(4);
        expect(prosody.speechRate.wordsPerMinute).toBe(240);
        expect(prosody.pitchHistogram.counts[48]).toBe(10);
        expect(prosody.pitchHistogram.getTotalFrames()).toBe(10);
        expect(prosody.highFrequencyEnergyRatioDb).toBeLessThan(-15);
        expect(prosody.voicePeriodicityDb).not.toBeNull();
    });

    it('reports the voiced share of a turn whose second half is silent', async () => {
        const samples = new Float32Array(FRAME_SAMPLES * 10);
        samples.set(toneOf(FRAME_SAMPLES * 5), 0);
        const prosody = await analyzer().analyze(samples, turnOf('silence', 1_000), new TonePitch().asPitch());

        expect(prosody.pitch.nbFrames).toBe(10);
        expect(prosody.pitch.voicedRatio).toBe(0.5);
        expect(prosody.pitch.medianHz).toBeCloseTo(TONE_HZ, 3);
    });

    it('keeps every measure finite on digital silence', async () => {
        const prosody = await analyzer().analyze(
            new Float32Array(FRAME_SAMPLES * 10),
            turnOf('un deux', 1_000),
            new TonePitch().asPitch(),
        );

        expect(prosody.pitch.nbFrames).toBe(10);
        expect(prosody.pitch.voicedRatio).toBe(0);
        expect(prosody.pitch.medianHz).toBe(0);
        expect(prosody.pitch.dispersionSemitones).toBe(0);
        expect(prosody.intensity.averageDbfs).toBe(-120);
        expect(prosody.intensity.dispersionDb).toBe(0);
        expect(prosody.pitchHistogram.getTotalFrames()).toBe(0);
        expect(Number.isFinite(prosody.speechRate.wordsPerMinute)).toBe(true);
    });

    it('measures zero frames for a turn shorter than one CREPE frame', async () => {
        const pitch = new TonePitch();
        const prosody = await analyzer().analyze(toneOf(FRAME_SAMPLES - 1), turnOf('oui', 0), pitch.asPitch());

        expect(pitch.frameLengths).toEqual([]);
        expect(prosody.pitch.nbFrames).toBe(0);
        expect(prosody.pitch.medianHz).toBe(0);
        expect(prosody.pitch.dispersionSemitones).toBe(0);
        expect(prosody.intensity.nbFrames).toBe(0);
        expect(prosody.intensity.averageDbfs).toBe(0);
        expect(prosody.speechRate.wordsPerMinute).toBe(0);
    });

    it('counts the acoustic syllables of an amplitude-modulated voiced turn', async () => {
        const nbFrames = 120;
        const samples = new Float32Array(FRAME_SAMPLES * nbFrames);
        const peakFrames = new Set([10, 11, 30, 31, 50, 51, 70, 71]);
        for (let frameIndex = 0; frameIndex < nbFrames; frameIndex++) {
            const amplitude = peakFrames.has(frameIndex) ? 0.5 : 0.01;
            for (let index = 0; index < FRAME_SAMPLES; index++) {
                const sampleIndex = frameIndex * FRAME_SAMPLES + index;
                samples[sampleIndex] = amplitude * Math.sin((2 * Math.PI * TONE_HZ * sampleIndex) / SAMPLE_RATE_HZ);
            }
        }

        const prosody = await analyzer().analyze(samples, turnOf('un deux', 1_200), new TonePitch().asPitch());

        expect(prosody.nbSyllables).toBe(4);
        expect(prosody.pitch.voicedRatio).toBe(1);
    });

    it('counts no syllable on silent or too-short audio', async () => {
        const silent = await analyzer().analyze(
            new Float32Array(FRAME_SAMPLES * 10),
            turnOf('silence', 1_000),
            new TonePitch().asPitch(),
        );
        const tooShort = await analyzer().analyze(
            toneOf(FRAME_SAMPLES - 1),
            turnOf('oui', 0),
            new TonePitch().asPitch(),
        );

        expect(silent.nbSyllables).toBe(0);
        expect(tooShort.nbSyllables).toBe(0);
    });

    it('counts no word on punctuation only', async () => {
        const prosody = await analyzer().analyze(toneOf(FRAME_SAMPLES), turnOf('... !', 1_000), new TonePitch().asPitch());

        expect(prosody.speechRate.nbWords).toBe(0);
        expect(prosody.speechRate.wordsPerMinute).toBe(0);
    });
});
