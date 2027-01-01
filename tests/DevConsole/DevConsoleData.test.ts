import { ScannedAudioFile } from '@/DevConsole/Value/ScannedAudioFile';
import { SeededEncounter } from '@/DevConsole/Value/SeededEncounter';
import { TimeRange } from '@/DevConsole/Value/TimeRange';
import { AudioEncryptionResult } from '@/Scenario/Value/AudioEncryptionResult';
import { FileStat } from '@/Scenario/Value/FileStat';

describe('ScannedAudioFile', () => {
    it('is encrypted when it has an encrypted copy', () => {
        expect(new ScannedAudioFile('a.wav', '/a.wav', 1, '/a.dat', 1_000).isEncrypted()).toBe(true);
    });

    it('is not encrypted without an encrypted copy', () => {
        expect(new ScannedAudioFile('a.wav', '/a.wav', 1, null, null).isEncrypted()).toBe(false);
    });

    it('returns a copy carrying the encrypted path and duration', () => {
        const file = new ScannedAudioFile('a.wav', '/a.wav', 12, null, null);

        const encrypted = file.withEncryptedCopy('/a.dat', 2_000);

        expect(encrypted).toEqual(new ScannedAudioFile('a.wav', '/a.wav', 12, '/a.dat', 2_000));
        expect(file.isEncrypted()).toBe(false);
    });
});

describe('AudioEncryptionResult', () => {
    it('summarizes both sizes and the rounded duration in seconds', () => {
        const result = new AudioEncryptionResult(new FileStat('/a.wav', 32_044), new FileStat('/a.dat', 32_100), 1_400);

        expect(result.getSummary()).toBe('32044 bytes → 32100 bytes (1s)');
    });
});

describe('SeededEncounter', () => {
    it('summarizes the seeded encounter and queue item uuids', () => {
        const seededEncounter = new SeededEncounter(
            { getUuid: () => 'encounter-1' } as never,
            { getUuid: () => 'queue-item-1' } as never,
        );

        expect(seededEncounter.getSummary()).toBe('encounter=encounter-1 queueItem=queue-item-1');
    });
});

describe('TimeRange', () => {
    it('is valid when it starts at or after zero and ends after its start', () => {
        expect(new TimeRange(0, 1).isValid()).toBe(true);
    });

    it('is invalid when it starts before zero', () => {
        expect(new TimeRange(-1, 1_000).isValid()).toBe(false);
    });

    it('is invalid when it does not end after its start', () => {
        expect(new TimeRange(1_000, 1_000).isValid()).toBe(false);
    });

    it('is invalid when a bound is not a number', () => {
        expect(new TimeRange(Number.NaN, 1_000).isValid()).toBe(false);
    });
});
