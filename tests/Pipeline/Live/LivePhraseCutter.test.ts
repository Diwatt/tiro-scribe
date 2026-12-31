/**
 * LivePhraseCutter tests - the vad pass running during the capture.
 *
 * Z - Zero: no prepared pass, no cursor, no phrase
 * O - One: a clean capture persists its phrases and lands the cursor on the covered audio
 * M - Many: lots and gaps interleave without any duplicated phrase
 * B - Boundaries: the cursor never passes the first gap
 * E - Exceptions: an unavailable model falls back silently, the recording is untouched
 */

import { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import { AsrEngineKind } from '@/InferenceModel/Asr';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { LivePhraseCutter } from '../../../src/Pipeline/Live/LivePhraseCutter';
import { ModelCache } from '../../../src/Pipeline/ModelLoading/ModelCache';
import { ReservedModelCollection } from '../../../src/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { StubAsrEngineSetting } from '../../helpers/StubAsrEngineSetting';

const WINDOW_SAMPLES = 512;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
const ENCOUNTER_ID = 'encounter-1';
const CONTINUOUS_VOICE_FRAMES = 906;
const CONTINUOUS_SILENCE_FRAMES = 16;
const CONTINUOUS_NB_FRAMES = CONTINUOUS_VOICE_FRAMES + CONTINUOUS_SILENCE_FRAMES;
const CONTINUOUS_SCRIPT = [
    ...new Array(CONTINUOUS_VOICE_FRAMES).fill(VOICED_PROBABILITY),
    ...new Array(CONTINUOUS_SILENCE_FRAMES).fill(SILENT_PROBABILITY),
] as number[];

const makeLot = (nbFrames: number, amplitude: number): Uint8Array => {
    const samples = new Int16Array(nbFrames * WINDOW_SAMPLES);
    samples.fill(amplitude);

    return new Uint8Array(samples.buffer);
};

const makeVad = (): { getConfig: () => { windowSamples: number; sampleRateHz: number }; reset: jest.Mock; run: jest.Mock } => ({
    getConfig: () => ({ windowSamples: WINDOW_SAMPLES, sampleRateHz: 16000 }),
    reset: jest.fn(),
    run: jest.fn(async () => 0),
});

const makeEncounter = (): Encounter =>
    ({
        getUuid: () => ENCOUNTER_ID,
        getLiveVadCoveredMs: () => 0,
    }) as unknown as Encounter;

const makePass = (probabilities: number[], engineSetting: StubAsrEngineSetting = new StubAsrEngineSetting()) => {
    const pendingProbabilities = [...probabilities];
    const vad = makeVad();
    vad.run.mockImplementation(async () =>
        pendingProbabilities.length > 0 ? (pendingProbabilities.shift() as number) : SILENT_PROBABILITY,
    );
    const modelCache = {
        load: jest.fn().mockResolvedValue(undefined),
        reserve: jest.fn((_owner: string) => ReservedModelCollection.create(new Map([[Vad.CAPABILITY, vad]]))),
        releaseReservations: jest.fn(),
    };
    const spokenPhraseRepository = { replacePhrasesStartingBetween: jest.fn().mockResolvedValue(undefined) };
    const encounterRepository = { updateLiveVadCoveredMsById: jest.fn().mockResolvedValue(undefined) };
    const logger = { debug: jest.fn(), info: jest.fn(), error: jest.fn() };

    const pass = new LivePhraseCutter(
        modelCache as unknown as ModelCache,
        new PcmSampleConverter(),
        engineSetting.asAsrEngineSetting(),
        spokenPhraseRepository as never,
        encounterRepository as never,
        logger as unknown as AppLogger,
    );

    return { pass, modelCache, spokenPhraseRepository, encounterRepository, logger, engineSetting };
};

const persistedBoundsOf = (spokenPhraseRepository: { replacePhrasesStartingBetween: jest.Mock }): Array<[number, number]> =>
    spokenPhraseRepository.replacePhrasesStartingBetween.mock.calls.map((call) => [call[1] as number, call[2] as number]);

describe('LivePhraseCutter', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should fall back silently when the vad model cannot load, the recording untouched', async () => {
        const { pass, modelCache, spokenPhraseRepository, encounterRepository } = makePass([]);
        modelCache.load.mockRejectedValue(new Error('model unavailable'));

        await pass.startFor(makeEncounter());
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(10, 0) });
        await pass.finish();

        expect(pass.isLivePassRunning()).toBe(false);
        expect(spokenPhraseRepository.replacePhrasesStartingBetween).not.toHaveBeenCalled();
        expect(encounterRepository.updateLiveVadCoveredMsById).not.toHaveBeenCalled();
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(LivePhraseCutter.RESERVATION_OWNER);
    });

    it('should persist the phrases it closes and land the cursor on the covered audio of a clean capture', async () => {
        const probabilities = [
            ...new Array(20).fill(SILENT_PROBABILITY),
            ...new Array(100).fill(VOICED_PROBABILITY),
            ...new Array(3).fill(SILENT_PROBABILITY),
        ];
        const { pass, modelCache, spokenPhraseRepository, encounterRepository } = makePass(probabilities);

        await pass.startFor(makeEncounter());
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(123, 1000) });
        await pass.finish();

        expect(modelCache.reserve).toHaveBeenCalledWith(LivePhraseCutter.RESERVATION_OWNER, [Vad.CAPABILITY]);
        expect(spokenPhraseRepository.replacePhrasesStartingBetween).toHaveBeenCalledTimes(1);
        const persisted = spokenPhraseRepository.replacePhrasesStartingBetween.mock.calls[0];
        expect(persisted[0]).toBe(ENCOUNTER_ID);
        expect(persisted[1]).toBe(14 * 32);
        expect(persisted[2]).toBe(123 * 32);
        expect(encounterRepository.updateLiveVadCoveredMsById).toHaveBeenCalledWith(ENCOUNTER_ID, 123 * 32);
        expect(modelCache.releaseReservations).toHaveBeenCalledWith(LivePhraseCutter.RESERVATION_OWNER);
    });

    it('should freeze the cursor at the first gap while still cutting what follows', async () => {
        const { pass, encounterRepository } = makePass(new Array(20).fill(SILENT_PROBABILITY));

        await pass.startFor(makeEncounter());
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(10, 0) });
        await pass.consume({ kind: 'gap', startSample: 10 * WINDOW_SAMPLES, nbSamples: 1000 });
        await pass.consume({ kind: 'samples', startSample: 10 * WINDOW_SAMPLES + 1000, data: makeLot(10, 0) });
        await pass.finish();

        expect(encounterRepository.updateLiveVadCoveredMsById).toHaveBeenCalledWith(ENCOUNTER_ID, 10 * 32);
        expect(encounterRepository.updateLiveVadCoveredMsById).toHaveBeenCalledTimes(1);
    });

    it('should ignore the lots that arrive once the pass finished', async () => {
        const { pass, spokenPhraseRepository, encounterRepository } = makePass(new Array(20).fill(VOICED_PROBABILITY));

        await pass.startFor(makeEncounter());
        await pass.finish();
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(10, 1000) });

        expect(pass.isLivePassRunning()).toBe(false);
        expect(spokenPhraseRepository.replacePhrasesStartingBetween).not.toHaveBeenCalled();
        expect(encounterRepository.updateLiveVadCoveredMsById).not.toHaveBeenCalled();
    });

    it('should flush the open phrase at finish when the capture cut it mid-phrase', async () => {
        const { pass, spokenPhraseRepository, encounterRepository } = makePass(new Array(100).fill(VOICED_PROBABILITY));

        await pass.startFor(makeEncounter());
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(100, 1000) });
        await pass.finish();

        expect(spokenPhraseRepository.replacePhrasesStartingBetween).toHaveBeenCalledTimes(1);
        const persisted = spokenPhraseRepository.replacePhrasesStartingBetween.mock.calls[0];
        expect(persisted[1]).toBe(0);
        expect(persisted[2]).toBe(100 * 32);
        expect(encounterRepository.updateLiveVadCoveredMsById).toHaveBeenLastCalledWith(ENCOUNTER_ID, 100 * 32);
    });

    it('should keep the Whisper policy: a continuous run closes a phrase up to the 30 s cap', async () => {
        const engineSetting = new StubAsrEngineSetting(AsrEngineKind.Whisper);
        const { pass, spokenPhraseRepository } = makePass(CONTINUOUS_SCRIPT, engineSetting);

        await pass.startFor(makeEncounter());
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(CONTINUOUS_NB_FRAMES, 1000) });
        await pass.finish();

        const bounds = persistedBoundsOf(spokenPhraseRepository);
        expect(bounds).toEqual([[0, 29_184]]);
        expect(bounds.every(([startMs, endMs]) => endMs - startMs <= 30_000)).toBe(true);
    });

    it('should never emit a phrase over the 27.5 s Parakeet cap', async () => {
        const engineSetting = new StubAsrEngineSetting(AsrEngineKind.ParakeetUltra);
        const { pass, spokenPhraseRepository } = makePass(CONTINUOUS_SCRIPT, engineSetting);

        await pass.startFor(makeEncounter());
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(CONTINUOUS_NB_FRAMES, 1000) });
        await pass.finish();

        const bounds = persistedBoundsOf(spokenPhraseRepository);
        expect(bounds).toEqual([
            [0, 22_496],
            [22_496, 29_312],
        ]);
        expect(bounds.every(([startMs, endMs]) => endMs - startMs <= 27_500)).toBe(true);
    });

    it('should apply an engine switch at the next pass, not once for all', async () => {
        const engineSetting = new StubAsrEngineSetting(AsrEngineKind.Whisper);
        const { pass, spokenPhraseRepository } = makePass([...CONTINUOUS_SCRIPT, ...CONTINUOUS_SCRIPT], engineSetting);

        await pass.startFor(makeEncounter());
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(CONTINUOUS_NB_FRAMES, 1000) });
        await pass.finish();

        engineSetting.setKind(AsrEngineKind.ParakeetUltra);
        await pass.startFor(makeEncounter());
        await pass.consume({ kind: 'samples', startSample: 0, data: makeLot(CONTINUOUS_NB_FRAMES, 1000) });
        await pass.finish();

        expect(persistedBoundsOf(spokenPhraseRepository)).toEqual([
            [0, 29_184],
            [0, 22_496],
            [22_496, 29_312],
        ]);
    });
});
