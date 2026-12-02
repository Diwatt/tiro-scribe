import { TwoVoiceDiarizationState, TwoVoiceAttributionSummary } from '@/DevConsole/State/TwoVoiceDiarizationState';
import { VoiceLabel } from '@/Pipeline/Diarize/VoiceLabel';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SecureRecorder } from 'secure-recorder';
import { TimeRange } from '@/DevConsole/Data/TimeRange';
import { CaptureAssertion } from '@/DevConsole/E2e/CaptureAssertion';

const UNCERTAIN_CONFIDENCE = 0.5;

const makeTurn = (speakerLabel: string, speakerConfidence: number | null): SpeechTurn =>
    new SpeechTurn('turn-1', 0, 1000, 'hello', speakerLabel, 0.9, null, speakerConfidence, 0);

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

    it('pre-fills the pure-therapist bench window of the fixture', () => {
        const state = makeState();

        expect(state.enrollmentStartMs.get()).toBe(TwoVoiceDiarizationState.BENCH_ENROLLMENT_START_MS);
        expect(state.enrollmentEndMs.get()).toBe(TwoVoiceDiarizationState.BENCH_ENROLLMENT_END_MS);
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
            { seedFromRecording: jest.fn().mockResolvedValue({ getUuid: () => 'therapist-1' }) } as any,
            { findVoiceReference: jest.fn().mockResolvedValue({ vector: [] }) } as any,
            {
                findOne: jest.fn(async () => {
                    callOrder.push('find');

                    return {
                        getUuid: () => 'encounter-1',
                        getEncryptedAudioPaths: () => ['/captures/encounter-1.dat'],
                    };
                }),
                findTranscriptionOf: jest.fn().mockResolvedValue({
                    getSpeechTurns: () => [
                        new SpeechTurn('turn-1', 0, 1000, 'hello', SpeechTurn.THERAPIST_SPEAKER_LABEL, 0.9, null, 1, 0),
                    ],
                }),
            } as any,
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
            await state.run('/captures/podcast_16k.wav', new TimeRange(97_000, 118_000));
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
