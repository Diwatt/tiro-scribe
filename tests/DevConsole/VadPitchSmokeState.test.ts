jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { VadPitchSmokeState } from '@/DevConsole/State/VadPitchSmokeState';
import { SmokeCheckId, SmokeCheckStatus } from '@/DevConsole/Value/SmokeCheck';
import { AudioFileDecoder } from '@/DevConsole/Ingest/AudioFileDecoder';
import { AppLogger } from '@/Core/AppLogger';
import { PitchEstimate } from '@/InferenceModel/Pitch';
import { PitchConfig } from '@/InferenceModel/Pitch/PitchConfig';
import { VadConfig } from '@/InferenceModel/Vad/VadConfig';
import type { Pitch } from '@/InferenceModel/Pitch';
import type { Vad } from '@/InferenceModel/Vad';
import type { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';

const WAV_PATH = '/Documents/speech_thomas_16k.wav';
const WINDOW_SAMPLES = 512;
const FRAME_SAMPLES = 1024;
const SAMPLE_RATE_HZ = 16000;
const EXPECTED_TONES_HZ = [220, 440, 880];

function createFakeVad(voiceProbability: number, silenceProbability: number): Vad {
    return {
        reset: jest.fn(),
        getConfig: () => new VadConfig(SAMPLE_RATE_HZ, WINDOW_SAMPLES, 64, 128),
        run: jest.fn().mockImplementation(async (pcmChunk: Float32Array) => {
            let total = 0;
            for (const sample of pcmChunk) {
                total += Math.abs(sample);
            }
            const isSilence = total / pcmChunk.length < 0.001;
            return isSilence ? silenceProbability : voiceProbability;
        }),
    } as unknown as Vad;
}

function createFakePitch(errorRate: number): Pitch {
    return {
        getConfig: () => new PitchConfig(SAMPLE_RATE_HZ, FRAME_SAMPLES, 360, 20, 31.7, 0.5),
        run: jest.fn().mockImplementation(async (frame: Float32Array) => {
            let peak = 0;
            let nbRisingCrossings = 0;
            for (let index = 1; index < frame.length; index += 1) {
                peak = Math.max(peak, Math.abs(frame[index]));
                if (frame[index - 1] <= 0 && frame[index] > 0) {
                    nbRisingCrossings += 1;
                }
            }
            if (peak < 0.01) {
                return new PitchEstimate(0, 0.01);
            }
            const hz = (nbRisingCrossings * SAMPLE_RATE_HZ) / frame.length;
            const nearestExpectedTone = EXPECTED_TONES_HZ.reduce((best, tone) =>
                Math.abs(tone - hz) < Math.abs(best - hz) ? tone : best,
            );
            return new PitchEstimate(nearestExpectedTone * (1 + errorRate), 0.9);
        }),
    } as unknown as Pitch;
}

function createFakeModelRegistry(vad: Vad, pitch: Pitch): InferenceModelRegistry {
    return {
        getModel: jest.fn().mockImplementation(async (capability: string) => {
            if (capability === 'vad') {
                return vad;
            }
            if (capability === 'pitch') {
                return pitch;
            }
            throw new Error(`unexpected capability ${capability}`);
        }),
    } as unknown as InferenceModelRegistry;
}

function createFakeDecoder(nbSamples: number): AudioFileDecoder {
    return {
        decodeFile: jest.fn().mockResolvedValue(new Float32Array(nbSamples).fill(0.25)),
    } as unknown as AudioFileDecoder;
}

function createLogger(): AppLogger {
    return { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
}

function createSmoke(vad: Vad, pitch: Pitch, nbDecodedSamples = WINDOW_SAMPLES * 12): VadPitchSmokeState {
    return new VadPitchSmokeState(
        createLogger(),
        createFakeModelRegistry(vad, pitch),
        createFakeDecoder(nbDecodedSamples),
    );
}

function findCheck(smoke: VadPitchSmokeState, checkId: SmokeCheckId) {
    const check = smoke.state$.get().checks.find((entry) => entry.id === checkId);
    if (!check) {
        throw new Error(`check ${checkId} missing from the state`);
    }
    return check;
}

describe('VadPitchSmokeState', () => {
    it('starts with all checks pending and not loading', () => {
        const smoke = createSmoke(createFakeVad(0.95, 0.01), createFakePitch(0));

        expect(smoke.isLoading()).toBe(false);
        expect(smoke.state$.get().checks).toHaveLength(6);
        expect(smoke.state$.get().checks.every((check) => check.status === SmokeCheckStatus.Pending)).toBe(true);
        expect(smoke.state$.get().getVerdict()).toBe(SmokeCheckStatus.Pending);
        expect(smoke.state$.get().error).toBeNull();
    });

    it('passes every check when voice is detected, silence is quiet and tones are exact', async () => {
        const smoke = createSmoke(createFakeVad(0.95, 0.01), createFakePitch(0));

        await smoke.run(WAV_PATH);

        expect(smoke.state$.get().getVerdict()).toBe(SmokeCheckStatus.Passed);
        for (const check of smoke.state$.get().checks) {
            expect(check.status).toBe(SmokeCheckStatus.Passed);
        }
    });

    it('reports a failed voice check when speech probability stays low but keeps running the rest', async () => {
        const smoke = createSmoke(createFakeVad(0.2, 0.01), createFakePitch(0));

        await smoke.run(WAV_PATH);

        const voiceCheck = findCheck(smoke, SmokeCheckId.VadVoice);
        expect(voiceCheck.status).toBe(SmokeCheckStatus.Failed);
        expect(voiceCheck.failureReason).toBeTruthy();
        expect(findCheck(smoke, SmokeCheckId.VadSilence).status).toBe(SmokeCheckStatus.Passed);
        expect(smoke.state$.get().getVerdict()).toBe(SmokeCheckStatus.Failed);
    });

    it('reports a failed silence check when silence probability stays high', async () => {
        const smoke = createSmoke(createFakeVad(0.95, 0.9), createFakePitch(0));

        await smoke.run(WAV_PATH);

        const silenceCheck = findCheck(smoke, SmokeCheckId.VadSilence);
        expect(silenceCheck.status).toBe(SmokeCheckStatus.Failed);
        expect(silenceCheck.failureReason).toBeTruthy();
        expect(findCheck(smoke, SmokeCheckId.VadVoice).status).toBe(SmokeCheckStatus.Passed);
    });

    it('fails every tone check when the measured frequency drifts beyond one percent', async () => {
        const smoke = createSmoke(createFakeVad(0.95, 0.01), createFakePitch(0.05));

        await smoke.run(WAV_PATH);

        expect(findCheck(smoke, SmokeCheckId.PitchTone220).status).toBe(SmokeCheckStatus.Failed);
        expect(findCheck(smoke, SmokeCheckId.PitchTone440).status).toBe(SmokeCheckStatus.Failed);
        expect(findCheck(smoke, SmokeCheckId.PitchTone880).status).toBe(SmokeCheckStatus.Failed);
        expect(findCheck(smoke, SmokeCheckId.PitchSilence).status).toBe(SmokeCheckStatus.Passed);
        expect(smoke.state$.get().getVerdict()).toBe(SmokeCheckStatus.Failed);
    });

    it('fails the pitch silence check when silent frames come back voiced', async () => {
        const failingSilencePitch = createFakePitch(0);
        (failingSilencePitch.run as jest.Mock).mockImplementation(async (frame: Float32Array) => {
            let peak = 0;
            for (const sample of frame) {
                peak = Math.max(peak, Math.abs(sample));
            }
            return peak < 0.01 ? new PitchEstimate(320, 0.9) : new PitchEstimate(440, 0.9);
        });
        const smoke = createSmoke(createFakeVad(0.95, 0.01), failingSilencePitch);

        await smoke.run(WAV_PATH);

        const silenceCheck = findCheck(smoke, SmokeCheckId.PitchSilence);
        expect(silenceCheck.status).toBe(SmokeCheckStatus.Failed);
        expect(silenceCheck.failureReason).toBeTruthy();
        expect(findCheck(smoke, SmokeCheckId.PitchTone440).status).toBe(SmokeCheckStatus.Passed);
    });

    it('resets the vad state before the voice stream and before the silence stream', async () => {
        const vad = createFakeVad(0.95, 0.01);
        const smoke = createSmoke(vad, createFakePitch(0));

        await smoke.run(WAV_PATH);

        expect(vad.reset).toHaveBeenCalledTimes(2);
    });

    it('drops the trailing partial segment instead of feeding a short one', async () => {
        const vad = createFakeVad(0.95, 0.01);
        const nbDecodedSamples = WINDOW_SAMPLES * 2 + 10;
        const smoke = createSmoke(vad, createFakePitch(0), nbDecodedSamples);

        await smoke.run(WAV_PATH);

        const vadRun = vad.run as jest.Mock;
        expect(vadRun).toHaveBeenCalledTimes(2 + VadPitchSmokeState.NB_SILENCE_WINDOWS);
        for (const call of vadRun.mock.calls) {
            expect(call[0]).toHaveLength(WINDOW_SAMPLES);
        }
    });

    it('rejects empty voice audio without loading any model', async () => {
        const modelRegistry = createFakeModelRegistry(createFakeVad(0.95, 0.01), createFakePitch(0));
        const smoke = new VadPitchSmokeState(createLogger(), modelRegistry, createFakeDecoder(0));

        await expect(smoke.run(WAV_PATH)).rejects.toThrow('Voice audio is empty');
        expect(modelRegistry.getModel).not.toHaveBeenCalled();
        expect(smoke.state$.get().error).toContain('Voice audio is empty');
        expect(smoke.isLoading()).toBe(false);
    });

    it('reports the error and stops loading when the vad model fails to load', async () => {
        const modelRegistry = {
            getModel: jest.fn().mockRejectedValue(new Error('download failed')),
        } as unknown as InferenceModelRegistry;
        const smoke = new VadPitchSmokeState(createLogger(), modelRegistry, createFakeDecoder(WINDOW_SAMPLES * 12));

        await expect(smoke.run(WAV_PATH)).rejects.toThrow('download failed');

        expect(smoke.state$.get().error).toContain('download failed');
        expect(smoke.isLoading()).toBe(false);
    });

    it('runs with the voice path set through the setter', async () => {
        const decoder = createFakeDecoder(WINDOW_SAMPLES * 12);
        const smoke = new VadPitchSmokeState(
            createLogger(),
            createFakeModelRegistry(createFakeVad(0.95, 0.01), createFakePitch(0)),
            decoder,
        );
        smoke.setVoiceWavPath(WAV_PATH);

        await smoke.runWithFormValues();

        expect(decoder.decodeFile).toHaveBeenCalledWith(WAV_PATH);
    });

    it('fails the tone checks with a no-voiced-frame reason when the model returns no frequency', async () => {
        const unvoicedPitch = createFakePitch(0);
        (unvoicedPitch.run as jest.Mock).mockResolvedValue(new PitchEstimate(0, 0.01));
        const smoke = createSmoke(createFakeVad(0.95, 0.01), unvoicedPitch);

        await smoke.run(WAV_PATH);

        const toneCheck = findCheck(smoke, SmokeCheckId.PitchTone220);
        expect(toneCheck.status).toBe(SmokeCheckStatus.Failed);
        expect(toneCheck.failureReason).toContain('no voiced frame');
        expect(findCheck(smoke, SmokeCheckId.PitchSilence).status).toBe(SmokeCheckStatus.Passed);
    });

    it('reports isLoading() true while a run is in flight', async () => {
        let releaseDecode: (samples: Float32Array) => void = () => undefined;
        const decoder = {
            decodeFile: jest.fn().mockImplementation(
                () =>
                    new Promise<Float32Array>((resolve) => {
                        releaseDecode = resolve;
                    }),
            ),
        } as unknown as AudioFileDecoder;
        const smoke = new VadPitchSmokeState(
            createLogger(),
            createFakeModelRegistry(createFakeVad(0.95, 0.01), createFakePitch(0)),
            decoder,
        );

        const pending = smoke.run(WAV_PATH);

        expect(smoke.isLoading()).toBe(true);
        releaseDecode(new Float32Array(WINDOW_SAMPLES * 12).fill(0.25));
        await pending;
        expect(smoke.isLoading()).toBe(false);
    });
});
