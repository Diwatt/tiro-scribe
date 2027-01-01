import { TwoVoiceDiarizationState, TwoVoiceAttributionSummary } from '@/DevConsole/State/TwoVoiceDiarizationState';
import { TherapistVoiceBench } from '@/DevConsole/Benchmark/TherapistVoiceBench';
import { SimilarityCell } from '@/DevConsole/Value/SimilarityCell';
import { SpeakerLineSimilarity } from '@/DevConsole/Value/SpeakerLineSimilarity';
import { ScenarioRunDirectory } from '@/DevConsole/E2e/ScenarioRunDirectory';
import { EnrollmentRecording } from '@/DevConsole/Seed/EnrollmentRecording';
import { SmokeCheckId, SmokeCheckStatus } from '@/DevConsole/Value/SmokeCheck';
import { VoiceLabel } from '@/Pipeline/Diarize/Value/VoiceLabel';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { SecureRecorder } from 'secure-recorder';
import { TimeRange } from '@/DevConsole/Value/TimeRange';
import { CaptureAssertion } from '@/DevConsole/E2e/CaptureAssertion';
import dayjs from 'dayjs';

const UNCERTAIN_CONFIDENCE = 0.5;

const makeTurn = (speakerLabel: string, speakerConfidence: number | null): SpeechTurn =>
    new SpeechTurn('turn-1', 0, 1000, 'hello', 0.9, new SpeakerAttribution(speakerLabel, speakerConfidence));

describe('TwoVoiceDiarizationState.summarizeTurns', () => {
    it('splits the turns across the two speakers', () => {
        const summary = TwoVoiceDiarizationState.summarizeTurns([
            makeTurn(SpeechTurn.THERAPIST_SPEAKER_LABEL, 1),
            makeTurn(VoiceLabel.PATIENT, 1),
            makeTurn(VoiceLabel.PATIENT, 1),
        ]);

        expect(summary.nbTurns).toBe(3);
        expect(summary.nbTherapistTurns).toBe(1);
        expect(summary.nbPatientTurns).toBe(2);
        expect(summary.nbUnattributedTurns).toBe(0);
        expect(summary.nbUncertainTurns).toBe(0);
    });

    it('counts a turn below the display threshold as uncertain', () => {
        const summary = TwoVoiceDiarizationState.summarizeTurns([
            makeTurn(SpeechTurn.THERAPIST_SPEAKER_LABEL, UNCERTAIN_CONFIDENCE),
        ]);

        expect(summary.nbUncertainTurns).toBe(1);
    });

    it('never counts a null confidence as uncertain', () => {
        const summary = TwoVoiceDiarizationState.summarizeTurns([makeTurn(SpeechTurn.THERAPIST_SPEAKER_LABEL, null)]);

        expect(summary.nbUncertainTurns).toBe(0);
    });

    it('pre-fills the real close capture as the default enrollment file', () => {
        const state = makeState();

        expect(state.enrollmentWavFileName$.get()).toBe(TwoVoiceDiarizationState.DEFAULT_ENROLLMENT_CLOSE_FILE_NAME);
    });

    it('dates the metrics run id with a readable sortable timestamp', () => {
        const runName = TwoVoiceDiarizationState.getMetricsRunName(dayjs.utc('2026-12-04T20:20:47.000Z'));

        expect(runName).toBe('diarization-2voices-2026-12-04 20:20');
    });

    it('pre-fills the therapist re-seed switch as enabled', () => {
        const state = makeState();

        expect(state.isTherapistReseedEnabled$.get()).toBe(true);
    });
    it('counts an unknown label as unattributed', () => {
        const summary = TwoVoiceDiarizationState.summarizeTurns([makeTurn('something-else', 1)]);

        expect(summary.nbUnattributedTurns).toBe(1);
        expect(summary.nbTherapistTurns).toBe(0);
        expect(summary.nbPatientTurns).toBe(0);
    });
});

const makeState = (): TwoVoiceDiarizationState =>
    new TwoVoiceDiarizationState(
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
    );

const makeVoiceBench = (therapistSeeder: unknown, voiceReferenceLoader: unknown): TherapistVoiceBench =>
    new TherapistVoiceBench(therapistSeeder as any, voiceReferenceLoader as any, {} as never, {} as never);

/** Stubs the whole capture path so a run reaches the report without fixtures. */
const spyCaptureFixtures = (): (() => void) => {
    const spies = [
        jest.spyOn(SecureRecorder, 'installSyntheticMicrophone').mockImplementation(async () => {}),
        jest.spyOn(SecureRecorder, 'waitForSyntheticExhaustion').mockImplementation(async () => {}),
        jest.spyOn(SecureRecorder, 'uninstallSyntheticMicrophone').mockResolvedValue(),
        jest.spyOn(CaptureAssertion, 'readFixturePcm').mockResolvedValue(new Uint8Array(16_000)),
        jest.spyOn(CaptureAssertion, 'readFixtureDurationMs').mockResolvedValue(600_000),
        jest.spyOn(CaptureAssertion, 'decryptRecordings').mockResolvedValue([]),
        jest.spyOn(CaptureAssertion.prototype, 'evaluate').mockReturnValue([]),
    ];

    return () => spies.forEach((spy) => spy.mockRestore());
};

describe('TwoVoiceDiarizationState.run', () => {
    it('drains the pipeline before installing the synthetic microphone', async () => {
        const callOrder: string[] = [];
        const logger = { debug: jest.fn(), info: jest.fn(), error: jest.fn() };
        const lifecycle = {
            waitUntilIdle: jest.fn(async () => {
                callOrder.push('drain');
            }),
        };
        const state = new TwoVoiceDiarizationState(
            logger as any,
            {
                start: jest.fn(async () => {
                    callOrder.push('start');

                    return 'encounter-1';
                }),
                stop: jest.fn(async () => {
                    callOrder.push('stop');
                }),
            } as any,
            lifecycle as any,
            { subscribe: jest.fn(() => () => {}) } as any,
            {
                findOne: jest.fn(async () => {
                    callOrder.push('find');

                    return {
                        getUuid: () => 'encounter-1',
                        getEncryptedAudioPaths: () => ['/captures/encounter-1.dat'],
                    };
                }),
                findTranscription: jest.fn().mockResolvedValue({
                    getSpeechTurns: () => [
                        new SpeechTurn('turn-1', 0, 1000, 'hello', 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL, 1)),
                    ],
                }),
            } as any,
            {} as never,
            makeVoiceBench(
                { seedFromRecording: jest.fn().mockResolvedValue({ getUuid: () => 'therapist-1' }) },
                { load: jest.fn().mockResolvedValue({ vector: [] }) },
            ),
        );
        const installSpy = jest
            .spyOn(SecureRecorder, 'installSyntheticMicrophone')
            .mockImplementation(async () => {
                callOrder.push('install');
            });
        const exhaustionSpy = jest
            .spyOn(SecureRecorder, 'waitForSyntheticExhaustion')
            .mockImplementation(async () => {
                callOrder.push('exhausted');
            });
        const uninstallSpy = jest.spyOn(SecureRecorder, 'uninstallSyntheticMicrophone').mockResolvedValue();
        const readFixtureSpy = jest
            .spyOn(CaptureAssertion, 'readFixturePcm')
            .mockResolvedValue(new Uint8Array(16_000));
        const readDurationSpy = jest
            .spyOn(CaptureAssertion, 'readFixtureDurationMs')
            .mockResolvedValue(600_000);
        const decryptSpy = jest.spyOn(CaptureAssertion, 'decryptRecordings').mockImplementation(async () => {
            callOrder.push('assert');

            return [];
        });
        const evaluateSpy = jest.spyOn(CaptureAssertion.prototype, 'evaluate').mockReturnValue([]);

        try {
            await state.run('/captures/podcast_16k.wav', '/captures/podcast_16k.wav', null);
        } finally {
            installSpy.mockRestore();
            exhaustionSpy.mockRestore();
            uninstallSpy.mockRestore();
            readFixtureSpy.mockRestore();
            readDurationSpy.mockRestore();
            decryptSpy.mockRestore();
            evaluateSpy.mockRestore();
        }

        // the capture only opens on a drained pipeline and stops on the
        // source's own exhaustion signal; the byte-identity assertion reads
        // the recording before the final drain (the .dat is destroyed there)
        expect(callOrder).toEqual(['drain', 'install', 'start', 'exhausted', 'stop', 'find', 'assert', 'drain']);
    });

    it('seeds the therapist from the enrollment file and replays the session file', async () => {
        const seededFrom: string[] = [];
        const replayedFrom: string[] = [];
        const seedFromRecording = jest.fn(async (wavPath: string) => {
            seededFrom.push(wavPath);

            return { getUuid: () => 'therapist-1' };
        });
        const state = new TwoVoiceDiarizationState(
            { debug: jest.fn(), info: jest.fn(), error: jest.fn() } as any,
            {
                start: jest.fn(async () => {
                    return 'encounter-1';
                }),
                stop: jest.fn(async () => {}),
            } as any,
            { waitUntilIdle: jest.fn(async () => {}) } as any,
            { subscribe: jest.fn(() => () => {}) } as any,
            {
                findOne: jest.fn(async () => ({
                    getUuid: () => 'encounter-1',
                    getEncryptedAudioPaths: () => ['/captures/encounter-1.dat'],
                })),
                findTranscription: jest.fn().mockResolvedValue({
                    getSpeechTurns: () => [
                        new SpeechTurn('turn-1', 0, 1000, 'hello', 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL, 1)),
                    ],
                }),
            } as any,
            {} as never,
            makeVoiceBench({ seedFromRecording }, { load: jest.fn().mockResolvedValue({ vector: [] }) }),
        );
        const installSpy = jest.spyOn(SecureRecorder, 'installSyntheticMicrophone').mockImplementation(async (path) => {
            replayedFrom.push(path);
        });
        const exhaustionSpy = jest.spyOn(SecureRecorder, 'waitForSyntheticExhaustion').mockImplementation(async () => {});
        const uninstallSpy = jest.spyOn(SecureRecorder, 'uninstallSyntheticMicrophone').mockResolvedValue();
        const readFixtureSpy = jest.spyOn(CaptureAssertion, 'readFixturePcm').mockResolvedValue(new Uint8Array(16_000));
        const readDurationSpy = jest.spyOn(CaptureAssertion, 'readFixtureDurationMs').mockResolvedValue(600_000);
        const decryptSpy = jest.spyOn(CaptureAssertion, 'decryptRecordings').mockResolvedValue([]);
        const evaluateSpy = jest.spyOn(CaptureAssertion.prototype, 'evaluate').mockReturnValue([]);

        try {
            await state.run('/captures/session.wav', '/captures/enrollment-close.wav', '/captures/enrollment-far.wav');
        } finally {
            installSpy.mockRestore();
            exhaustionSpy.mockRestore();
            uninstallSpy.mockRestore();
            readFixtureSpy.mockRestore();
            readDurationSpy.mockRestore();
            decryptSpy.mockRestore();
            evaluateSpy.mockRestore();
        }

        expect(seededFrom).toEqual(['/captures/enrollment-close.wav']);
        expect(replayedFrom).toEqual(['/captures/session.wav']);
        // the whole enrollment file is the enrollment range
        expect(seedFromRecording).toHaveBeenCalledWith(
            '/captures/enrollment-close.wav',
            new TimeRange(0, 600_000),
            expect.objectContaining({ email: 'dev@tiro-scribe.local' }),
            new EnrollmentRecording('/captures/enrollment-far.wav', new TimeRange(0, 600_000)),
        );
    });

    it('rejects a blank enrollment file name without running', async () => {
        const state = makeState();
        state.setEnrollmentWavFileName('   ');

        await expect(state.runWithFormValues()).rejects.toMatchObject({ code: 'ENROLLMENT_FILE_REQUIRED' });
    });

    it('reuses the enrolled therapist when the re-seed is off', async () => {
        const seedFromRecording = jest.fn();
        const load = jest.fn().mockResolvedValue({ vector: [] });
        const state = new TwoVoiceDiarizationState(
            { debug: jest.fn(), info: jest.fn(), error: jest.fn() } as any,
            { start: jest.fn(async () => 'encounter-1'), stop: jest.fn(async () => {}) } as any,
            { waitUntilIdle: jest.fn(async () => {}) } as any,
            { subscribe: jest.fn(() => () => {}) } as any,
            {
                findOne: jest.fn(async () => ({
                    getUuid: () => 'encounter-1',
                    getEncryptedAudioPaths: () => ['/captures/encounter-1.dat'],
                })),
                findTranscription: jest.fn().mockResolvedValue({
                    getSpeechTurns: () => [
                        new SpeechTurn('turn-1', 0, 1000, 'hello', 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL, 1)),
                    ],
                }),
            } as any,
            {} as never,
            makeVoiceBench({ seedFromRecording }, { load }),
        );
        const restoreSpies = spyCaptureFixtures();

        try {
            await state.run('/captures/session.wav', '/captures/enrollment-close.wav', null, false);
        } finally {
            restoreSpies();
        }

        expect(seedFromRecording).not.toHaveBeenCalled();
        expect(load).toHaveBeenCalledTimes(1);
        const enrollmentCheck = state.state$.checks
            .get()
            .find((check) => check.id === SmokeCheckId.DiarizationEnrollment);
        expect(enrollmentCheck?.status).toBe(SmokeCheckStatus.Passed);
        expect(enrollmentCheck?.summary).toContain('reusing the enrolled therapist');
    });

    it('refuses to run without an enrolled therapist when the re-seed is off', async () => {
        const state = new TwoVoiceDiarizationState(
            { debug: jest.fn(), info: jest.fn(), error: jest.fn() } as any,
            {} as never,
            {} as never,
            { subscribe: jest.fn(() => () => {}) } as any,
            {} as never,
            {} as never,
            makeVoiceBench({ seedFromRecording: jest.fn() }, { load: jest.fn().mockResolvedValue(null) }),
        );

        await expect(
            state.run('/captures/session.wav', '/captures/enrollment-close.wav', null, false),
        ).rejects.toMatchObject({ code: 'NO_VOICE_REFERENCE' });
        expect(state.state$.isLoading.get()).toBe(false);
    });
    it('records the captured encounter in the purge manifest of its run directory', async () => {
        const state = new TwoVoiceDiarizationState(
            { debug: jest.fn(), info: jest.fn(), error: jest.fn() } as any,
            { start: jest.fn(async () => 'encounter-1'), stop: jest.fn(async () => {}) } as any,
            { waitUntilIdle: jest.fn(async () => {}) } as any,
            { subscribe: jest.fn(() => () => {}) } as any,
            {
                findOne: jest.fn(async () => ({
                    getUuid: () => 'encounter-1',
                    getEncryptedAudioPaths: () => ['/captures/encounter-1.dat'],
                })),
                findTranscription: jest.fn().mockResolvedValue({
                    getSpeechTurns: () => [
                        new SpeechTurn('turn-1', 0, 1000, 'hello', 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL, 1)),
                    ],
                }),
            } as any,
            {} as never,
            makeVoiceBench({ seedFromRecording: jest.fn().mockResolvedValue({ getUuid: () => 'therapist-1' }) }, { load: jest.fn() }),
        );
        const openSpy = jest
            .spyOn(ScenarioRunDirectory.prototype, 'open')
            .mockResolvedValue('/runs/diarization-2voices-1');
        const recordEncounterSpy = jest
            .spyOn(ScenarioRunDirectory.prototype, 'recordEncounter')
            .mockResolvedValue(undefined);
        const restoreSpies = spyCaptureFixtures();

        try {
            await state.run('/captures/session.wav', '/captures/enrollment-close.wav', null);
            expect(openSpy).toHaveBeenCalledWith('diarization-2voices');
            expect(recordEncounterSpy).toHaveBeenCalledWith('encounter-1');
        } finally {
            openSpy.mockRestore();
            recordEncounterSpy.mockRestore();
            restoreSpies();
        }
    });
});

describe('TwoVoiceDiarizationState.purgeBenchEncounters', () => {
    const makePurgeState = (
        findOne: jest.Mock,
        encounterPurge: { purgeLeftovers: jest.Mock; purgeEncounter: jest.Mock },
    ): TwoVoiceDiarizationState =>
        new TwoVoiceDiarizationState(
            { debug: jest.fn(), info: jest.fn(), error: jest.fn() } as any,
            {} as never,
            {} as never,
            {} as never,
            { findOne } as any,
            encounterPurge as any,
            {} as never,
        );

    it('purges the manifest leftovers and the encounter the form names', async () => {
        const encounter = { getUuid: () => 'bench-encounter-1' };
        const findOne = jest.fn().mockResolvedValue(encounter);
        const encounterPurge = {
            purgeLeftovers: jest.fn().mockResolvedValue(2),
            purgeEncounter: jest.fn().mockResolvedValue(undefined),
        };
        const state = makePurgeState(findOne, encounterPurge);
        state.setPurgeUuid(' bench-encounter-1 ');

        await state.purgeBenchEncounters();

        expect(encounterPurge.purgeLeftovers).toHaveBeenCalledTimes(1);
        expect(findOne).toHaveBeenCalledWith({ uuid: 'bench-encounter-1' });
        expect(encounterPurge.purgeEncounter).toHaveBeenCalledWith(encounter);
        expect(state.purgeReport$.get()).toBe('purged 3 bench encounters');
        expect(state.state$.error.get()).toBeNull();
    });

    it('purges only the manifest leftovers when the form names no uuid', async () => {
        const encounterPurge = {
            purgeLeftovers: jest.fn().mockResolvedValue(2),
            purgeEncounter: jest.fn(),
        };
        const state = makePurgeState(jest.fn(), encounterPurge);

        await state.purgeBenchEncounters();

        expect(encounterPurge.purgeEncounter).not.toHaveBeenCalled();
        expect(state.purgeReport$.get()).toBe('purged 2 bench encounters');
    });

    it('reports an unknown purge uuid on the error channel', async () => {
        const findOne = jest.fn().mockResolvedValue(null);
        const encounterPurge = {
            purgeLeftovers: jest.fn().mockResolvedValue(2),
            purgeEncounter: jest.fn(),
        };
        const state = makePurgeState(findOne, encounterPurge);
        state.setPurgeUuid('bench-encounter-1');

        await state.purgeBenchEncounters();

        expect(state.purgeReport$.get()).toBeNull();
        expect(state.state$.error.get()).toContain('No encounter bench-encounter-1 to purge');
        expect(encounterPurge.purgeEncounter).not.toHaveBeenCalled();
    });
});

describe('TwoVoiceAttributionSummary', () => {
    it('carries the counts it was built with', () => {
        const summary = new TwoVoiceAttributionSummary(4, 3, 1, 0, 2);

        expect(summary.nbTurns).toBe(4);
        expect(summary.nbTherapistTurns).toBe(3);
        expect(summary.nbPatientTurns).toBe(1);
        expect(summary.nbUnattributedTurns).toBe(0);
        expect(summary.nbUncertainTurns).toBe(2);
    });
});

describe('TherapistVoiceBench.scoreSimilarityMatrix', () => {
    const THERAPIST = VoiceLabel.THERAPIST;
    const PATIENT = VoiceLabel.PATIENT;

    it('groups one cell per actual-voice/profile pair with the similarity distribution', () => {
        const cells = TherapistVoiceBench.scoreSimilarityMatrix([
            new SpeakerLineSimilarity(THERAPIST, THERAPIST, 0.6),
            new SpeakerLineSimilarity(THERAPIST, THERAPIST, 0.7),
            new SpeakerLineSimilarity(THERAPIST, PATIENT, 0.1),
            new SpeakerLineSimilarity(PATIENT, THERAPIST, 0.2),
            new SpeakerLineSimilarity(PATIENT, PATIENT, 0.5),
        ]);

        expect(cells).toHaveLength(4);
        expect(getCell(cells, THERAPIST, THERAPIST)).toMatchObject({ minSimilarity: 0.6, maxSimilarity: 0.7, nbChunks: 2 });
        expect(getCell(cells, THERAPIST, THERAPIST).getMeanSimilarity()).toBeCloseTo(0.65, 5);
        expect(getCell(cells, THERAPIST, PATIENT)).toMatchObject({ minSimilarity: 0.1, maxSimilarity: 0.1, nbChunks: 1 });
        expect(getCell(cells, PATIENT, THERAPIST)).toMatchObject({ minSimilarity: 0.2, maxSimilarity: 0.2, nbChunks: 1 });
        expect(getCell(cells, PATIENT, PATIENT)).toMatchObject({ minSimilarity: 0.5, maxSimilarity: 0.5, nbChunks: 1 });
    });

    it('keeps an unknown voice as its own cell', () => {
        const cells = TherapistVoiceBench.scoreSimilarityMatrix([
            new SpeakerLineSimilarity('stranger', THERAPIST, 0.3),
        ]);

        expect(cells).toHaveLength(1);
        expect(cells[0].actualVoice).toBe('stranger');
        expect(cells[0].profile).toBe(THERAPIST);
    });

    it('returns no cell when no similarity was scored', () => {
        expect(TherapistVoiceBench.scoreSimilarityMatrix([])).toHaveLength(0);
    });
});

describe('SimilarityCell', () => {
    it('averages the scored values', () => {
        expect(SimilarityCell.getMean([0.2, 0.4, 0.6])).toBeCloseTo(0.4, 5);
    });
});

function getCell(cells: readonly SimilarityCell[], actualVoice: string, profile: string): SimilarityCell {
    const cell = cells.find((candidate) => candidate.actualVoice === actualVoice && candidate.profile === profile);
    if (cell == null) {
        throw new Error(`no cell for ${actualVoice}->${profile}`);
    }

    return cell;
}
