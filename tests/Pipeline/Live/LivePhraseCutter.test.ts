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
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { LivePhraseCutter } from '../../../src/Pipeline/Live/LivePhraseCutter';
import { ModelCache } from '../../../src/Pipeline/ModelLoading/ModelCache';
import { ReservedModels } from '../../../src/Pipeline/ModelLoading/Value/ReservedModels';

const WINDOW_SAMPLES = 512;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
const ENCOUNTER_ID = 'encounter-1';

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

const makePass = (probabilities: number[]) => {
    const vad = makeVad();
    vad.run.mockImplementation(async () => (probabilities.length > 0 ? (probabilities.shift() as number) : SILENT_PROBABILITY));
    const modelCache = {
        load: jest.fn().mockResolvedValue(undefined),
        reserve: jest.fn((_owner: string) => ReservedModels.create(new Map([[Vad.CAPABILITY, vad]]))),
        releaseReservations: jest.fn(),
    };
    const spokenPhraseRepository = { replacePhrasesStartingBetween: jest.fn().mockResolvedValue(undefined) };
    const encounterRepository = { updateLiveVadCoveredMsById: jest.fn().mockResolvedValue(undefined) };
    const logger = { debug: jest.fn(), info: jest.fn(), error: jest.fn() };

    const pass = new LivePhraseCutter(
        modelCache as unknown as ModelCache,
        new PcmSampleConverter(),
        AudioCutterPolicy.createForAsr(30000),
        spokenPhraseRepository as never,
        encounterRepository as never,
        logger as unknown as AppLogger,
    );

    return { pass, modelCache, spokenPhraseRepository, encounterRepository, logger };
};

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
});
