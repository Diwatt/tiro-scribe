/**
 * SessionSnrAnalyzer tests: the recording is streamed in chunks, speech frames
 * inside vad phrases are compared with the out-of-speech floor, digital silence
 * never enters the floor, fewer than 50 valid floor frames leave the SNR null
 * and an encounter without vad phrase or duration is never read.
 */

import { AudioFormat } from '@/Core/AudioFormat';
import { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { SessionSnrAnalyzer } from '@/Pipeline';
import type { RecordingSampleReader } from '@/Pipeline/Recording/RecordingSampleReader';

const SPEECH_AMPLITUDE = 0.5;
const NOISE_AMPLITUDE = 0.001;

const samplesOf = (durationMs: number, amplitudeAtMs: (ms: number) => number): Float32Array => {
    const nbSamples = Math.round(AudioFormat.getNbSamplesOf(durationMs));
    const samples = new Float32Array(nbSamples);
    for (let index = 0; index < nbSamples; index++) {
        samples[index] = amplitudeAtMs(AudioFormat.getDurationMsOf(index));
    }

    return samples;
};

const readerOf = (samples: Float32Array): { reader: RecordingSampleReader; read: jest.Mock } => {
    const read = jest.fn(async (startSample: number, endSample: number) => samples.slice(startSample, endSample));

    return { reader: { read } as unknown as RecordingSampleReader, read };
};

const phraseOf = (startMs: number, endMs: number): SpokenPhrase =>
    SpokenPhrase.create('encounter-1', startMs, endMs, 'silero-vad@5');

const encounterOf = (totalDuration: number): Encounter =>
    new Encounter({ uuid: 'encounter-1', totalDuration });

describe('SessionSnrAnalyzer', () => {
    const analyzer = (): SessionSnrAnalyzer => new SessionSnrAnalyzer();

    it('streams the recording in chunks and measures speech over the silence floor', async () => {
        const samples = samplesOf(25_000, (ms) => (ms >= 1_000 && ms <= 2_000 ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE));
        const { reader, read } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(25_000), [phraseOf(1_000, 2_000)], reader);

        expect(read).toHaveBeenCalledTimes(2);
        expect(reading.speechLevelDbfs).toBeCloseTo(20 * Math.log10(SPEECH_AMPLITUDE), 1);
        expect(reading.noiseFloorDbfs).toBeCloseTo(20 * Math.log10(NOISE_AMPLITUDE), 1);
        expect(reading.snrDb).toBeCloseTo(
            20 * Math.log10(SPEECH_AMPLITUDE) - 20 * Math.log10(NOISE_AMPLITUDE),
            1,
        );
    });

    it('excludes digital silence from the floor and leaves the SNR null without valid floor frames', async () => {
        const samples = samplesOf(6_000, (ms) => (ms >= 1_000 && ms <= 2_000 ? SPEECH_AMPLITUDE : 0));
        const { reader } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(6_000), [phraseOf(1_000, 2_000)], reader);

        expect(reading.speechLevelDbfs).toBeCloseTo(20 * Math.log10(SPEECH_AMPLITUDE), 1);
        expect(reading.noiseFloorDbfs).toBeNull();
        expect(reading.snrDb).toBeNull();
    });

    it('leaves the floor null below 50 valid silence frames', async () => {
        const samples = samplesOf(1_500, (ms) => (ms >= 500 && ms <= 1_300 ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE));
        const { reader } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(1_500), [phraseOf(500, 1_300)], reader);

        expect(reading.speechLevelDbfs).not.toBeNull();
        expect(reading.noiseFloorDbfs).toBeNull();
        expect(reading.snrDb).toBeNull();
    });

    it('leaves the SNR null when no frame falls inside a speech phrase', async () => {
        const samples = samplesOf(4_000, () => NOISE_AMPLITUDE);
        const { reader } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(4_000), [phraseOf(10_000, 11_000)], reader);

        expect(reading.speechLevelDbfs).toBeNull();
        expect(reading.noiseFloorDbfs).not.toBeNull();
        expect(reading.snrDb).toBeNull();
    });

    it('reads nothing without vad phrase or declared duration', async () => {
        const samples = samplesOf(1_000, () => NOISE_AMPLITUDE);
        const { reader, read } = readerOf(samples);

        const withoutPhrase = await analyzer().analyze(encounterOf(1_000), [], reader);
        const withoutDuration = await analyzer().analyze(encounterOf(0), [phraseOf(0, 500)], reader);

        expect(read).not.toHaveBeenCalled();
        expect(withoutPhrase.snrDb).toBeNull();
        expect(withoutDuration.snrDb).toBeNull();
    });
});
